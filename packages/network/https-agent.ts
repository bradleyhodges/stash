import { Agent, type RequestOptions } from "node:https";
import { isIP, Socket } from "node:net";
import type { Duplex } from "node:stream";

import type { NetworkDns } from "./dns";
import type { NetworkPolicy } from "./settings";

/** An operation-scoped SDK agent that cannot reopen sockets after cancellation. */
export class NetworkHttpsAgent extends Agent {
    private stopped = false;

    constructor(
        private readonly policy: NetworkPolicy,
        dns: NetworkDns,
        private readonly signal: AbortSignal,
    ) {
        super({
            lookup: dns.lookup,
            family: policy.forceIpv4 ? 4 : undefined,
            autoSelectFamily: !policy.forceIpv4,
            keepAlive: false,
            maxSockets: 8,
            maxTotalSockets: 8,
            maxFreeSockets: 0,
            timeout: policy.timeoutMs,
        });
    }

    override createConnection(
        options: RequestOptions,
        callback?: (error: Error | null, stream: Duplex) => void,
    ): Duplex | null | undefined {
        const host = (options.hostname ?? options.host ?? "").replace(
            /^\[|\]$/g,
            "",
        );
        if (this.stopped || this.signal.aborted) {
            return new Socket().destroy(
                new Error("The instance network SDK operation has ended."),
            );
        }
        if (this.policy.forceIpv4 && isIP(host) === 6) {
            return new Socket().destroy(
                new Error(
                    "IPv6 destinations are disabled by the instance network settings.",
                ),
            );
        }

        // Node destroys pending TLS handshakes as well as established sockets on abort.
        return super.createConnection(
            { ...options, signal: this.signal },
            callback,
        );
    }

    override destroy(): void {
        this.stopped = true;
        super.destroy();
    }
}
