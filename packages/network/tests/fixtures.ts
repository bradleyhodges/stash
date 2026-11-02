import { createSocket } from "node:dgram";
import { Resolver } from "node:dns/promises";
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";

import type { NetworkSettings } from "../settings";

export const settings: NetworkSettings = {
    is_network_use_dns_cache: false,
    network_dns_cache_min_ttl: 0,
    network_dns_cache_max_ttl: -1,
    is_network_use_custom_dns_resolver: true,
    network_custom_dns_resolver_ipv4_primary: "127.0.0.1",
    network_custom_dns_resolver_ipv4_secondary: "",
    network_custom_dns_resolver_ipv6_primary: "",
    network_custom_dns_resolver_ipv6_secondary: "",
    is_network_force_ipv4_resolution: false,
    is_network_api_request_timeout_secs: 30,
};

/** Minimal authoritative UDP DNS fixture; no internet access or machine DNS mutation. */
export async function dnsFixture(ttl = 20) {
    const socket = createSocket("udp4");
    const queries: { name: string; type: number }[] = [];
    socket.on("message", (packet, remote) => {
        let offset = 12;
        const labels: string[] = [];
        while (packet[offset] !== 0) {
            const length = packet[offset];
            labels.push(
                packet.subarray(offset + 1, offset + 1 + length).toString(),
            );
            offset += length + 1;
        }
        offset += 1;
        const name = labels.join(".");
        const type = packet.readUInt16BE(offset);
        queries.push({ name, type });
        const question = packet.subarray(12, offset + 4);
        const failed = name.startsWith("failed.");
        const exists = !name.startsWith("missing.") && !failed;
        const hasAnswer = exists && (type === 1 || type === 28);
        const header = Buffer.alloc(12);
        packet.copy(header, 0, 0, 2);
        header.writeUInt16BE(failed ? 0x8182 : exists ? 0x8180 : 0x8183, 2);
        header.writeUInt16BE(1, 4);
        header.writeUInt16BE(hasAnswer ? 1 : 0, 6);
        let answer = Buffer.alloc(0);
        if (hasAnswer) {
            const address =
                type === 1
                    ? Buffer.from([127, 0, 0, 1])
                    : Buffer.from("00000000000000000000000000000001", "hex");
            answer = Buffer.alloc(12 + address.length);
            answer.writeUInt16BE(0xc00c, 0);
            answer.writeUInt16BE(type, 2);
            answer.writeUInt16BE(1, 4);
            answer.writeUInt32BE(ttl, 6);
            answer.writeUInt16BE(address.length, 10);
            address.copy(answer, 12);
        }
        socket.send(
            Buffer.concat([header, question, answer]),
            remote.port,
            remote.address,
        );
    });
    await new Promise<void>((resolve) => socket.bind(0, "127.0.0.1", resolve));
    const address = socket.address();
    const resolver = new Resolver({ timeout: 100, tries: 1 });
    resolver.setServers([`127.0.0.1:${address.port}`]);

    return {
        resolver,
        queries,
        close: () =>
            new Promise<void>((resolve) => {
                resolver.cancel();
                socket.close(() => resolve());
            }),
    };
}

export async function httpFixture(handler: RequestListener) {
    const server = createServer(handler);
    await new Promise<void>((resolve) =>
        server.listen(0, "127.0.0.1", resolve),
    );
    const address = server.address() as AddressInfo;

    return {
        server,
        port: address.port,
        url: `http://fixture.test:${address.port}`,
        close: () =>
            new Promise<void>((resolve, reject) => {
                server.closeAllConnections();
                server.close((error) => (error ? reject(error) : resolve()));
            }),
    };
}
