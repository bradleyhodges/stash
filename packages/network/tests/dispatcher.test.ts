import assert from "node:assert/strict";
import type { ServerResponse } from "node:http";
import type { Duplex } from "node:stream";
import { type TestContext, test } from "node:test";
import type { Dispatcher } from "undici";
import { NetworkDispatcher } from "../dispatcher";
import { NetworkDns } from "../dns";
import { networkPolicy } from "../settings";
import { httpFixture, settings } from "./fixtures";

interface Deferred<T> {
    promise: Promise<T>;
    resolve: (value: T | PromiseLike<T>) => void;
    reject: (error: unknown) => void;
}

/** Expose a promise's settlement callbacks for a later dispatcher event. */
const deferred = <T>(): Deferred<T> => {
    let resolve!: Deferred<T>["resolve"];
    let reject!: Deferred<T>["reject"];

    // The promise executor runs synchronously and assigns both callbacks
    const promise = new Promise<T>((onResolve, onReject) => {
        resolve = onResolve;
        reject = onReject;
    });

    return { promise, resolve, reject };
};

interface DispatcherFixture {
    dispatcher: NetworkDispatcher;
    completions: () => number;
}

/**
 * Track dispatch completions and register resource cleanup for the test.
 *
 * @param t - The test context that owns the dispatcher and resolver.
 *
 * @returns The dispatcher and a function to read its completion count.
 */
const dispatcherFixture = (t: TestContext): DispatcherFixture => {
    const policy = networkPolicy(settings);
    const dns = new NetworkDns(policy);
    let completions = 0;
    const dispatcher = new NetworkDispatcher(policy, dns, () => {
        completions++;
    });

    t.after(async () => {
        await dispatcher.shutdown();
        dns.close();
    });

    return { dispatcher, completions: (): number => completions };
};

/** Class methods and private state exercise Undici's actual handler receiver contract. */
class ResponseHandler implements Dispatcher.DispatchHandler {
    readonly headers = deferred<void>();
    readonly completed = deferred<string>();
    readonly chunks: Buffer[] = [];
    #started = false;

    onRequestStart(): void {
        this.#started = true;
    }

    onResponseStart(): void {
        assert.equal(this.#started, true);
        this.headers.resolve();
    }

    onResponseData(
        _controller: Dispatcher.DispatchController,
        chunk: Buffer,
    ): void {
        this.chunks.push(chunk);
    }

    onResponseEnd(): void {
        assert.equal(this.#started, true);
        this.completed.resolve(Buffer.concat(this.chunks).toString());
    }

    onResponseError(
        _controller: Dispatcher.DispatchController,
        error: Error,
    ): void {
        this.completed.reject(error);
    }
}

test("v2 class handlers retain their receiver and remain active until the body ends", async (t) => {
    let response!: ServerResponse;
    const http = await httpFixture((_request, incoming) => {
        response = incoming;
        response.write("first");
    });
    t.after(http.close);
    const { dispatcher, completions } = dispatcherFixture(t);
    const handler = new ResponseHandler();
    dispatcher.dispatch(
        { origin: `http://127.0.0.1:${http.port}`, path: "/", method: "GET" },
        handler,
    );
    await handler.headers.promise;
    assert.equal(dispatcher.activeRequests, 1);
    assert.equal(completions(), 0);
    response.end(" last");
    assert.equal(await handler.completed.promise, "first last");
    assert.equal(dispatcher.activeRequests, 0);
    assert.equal(completions(), 1);
});

test("a v2 response handler can cancel a streaming request without leaking accounting", async (t) => {
    const http = await httpFixture((_request, response) =>
        response.write("first"),
    );
    t.after(http.close);
    const { dispatcher, completions } = dispatcherFixture(t);
    const reason = new Error("Stop streaming");
    class CancelHandler extends ResponseHandler {
        override onResponseData(
            controller: Dispatcher.DispatchController,
        ): void {
            controller.abort(reason);
        }
    }
    const handler = new CancelHandler();
    const rejected = assert.rejects(
        handler.completed.promise,
        (error) => error === reason,
    );
    dispatcher.dispatch(
        { origin: `http://127.0.0.1:${http.port}`, path: "/", method: "GET" },
        handler,
    );
    await rejected;
    assert.equal(dispatcher.activeRequests, 0);
    assert.equal(completions(), 1);
});

test("completion callback errors notify the original handler and release the request once", async (t) => {
    const http = await httpFixture((_request, response) =>
        response.end("done"),
    );
    t.after(http.close);
    const { dispatcher, completions } = dispatcherFixture(t);
    const reason = new Error("Consumer rejected completion");
    class RejectCompletionHandler extends ResponseHandler {
        override onResponseEnd(): never {
            throw reason;
        }
    }
    const handler = new RejectCompletionHandler();
    const rejected = assert.rejects(
        handler.completed.promise,
        (error) => error === reason,
    );
    dispatcher.dispatch(
        { origin: `http://127.0.0.1:${http.port}`, path: "/", method: "GET" },
        handler,
    );
    await rejected;
    assert.equal(dispatcher.activeRequests, 0);
    assert.equal(completions(), 1);
});

test("synchronous dispatch rejection and a throwing error callback release accounting once", async (t) => {
    const { dispatcher, completions } = dispatcherFixture(t);
    const reason = new Error("Consumer error callback failed");
    assert.throws(
        () =>
            dispatcher.dispatch(
                {
                    origin: "http://127.0.0.1",
                    path: "invalid-path",
                    method: "GET",
                },
                {
                    onResponseError: () => {
                        throw reason;
                    },
                },
            ),
        (error) => error === reason,
    );
    assert.equal(dispatcher.activeRequests, 0);
    assert.equal(completions(), 1);
});

test("an upgraded connection completes dispatch accounting when the socket is handed over", async (t) => {
    const http = await httpFixture(() => undefined);
    t.after(http.close);
    http.server.on("upgrade", (_request, socket) => {
        socket.end(
            "HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: fixture\r\n\r\n",
        );
    });
    const { dispatcher, completions } = dispatcherFixture(t);
    const upgraded = deferred<void>();
    class UpgradeHandler {
        #started = false;
        onRequestStart(): void {
            this.#started = true;
        }
        onRequestUpgrade(
            _controller: Dispatcher.DispatchController,
            status: number,
            _headers: unknown,
            socket: Duplex,
        ): void {
            assert.equal(this.#started, true);
            assert.equal(status, 101);
            socket.destroy();
            upgraded.resolve();
        }
        onResponseError(
            _controller: Dispatcher.DispatchController,
            error: Error,
        ): void {
            upgraded.reject(error);
        }
    }
    dispatcher.dispatch(
        {
            origin: `http://127.0.0.1:${http.port}`,
            path: "/",
            method: "GET",
            upgrade: "fixture",
        },
        new UpgradeHandler(),
    );
    await upgraded.promise;
    assert.equal(dispatcher.activeRequests, 0);
    assert.equal(completions(), 1);
});
