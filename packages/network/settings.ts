import { isIP } from "node:net";

const MAX_CACHE_TTL_SECONDS = 86_400;

const MAX_REQUEST_TIMEOUT_SECONDS = 300;

/** The network columns in the instance configuration; unrelated columns are ignored. */
export interface NetworkSettings {
    is_network_use_dns_cache: boolean;
    network_dns_cache_min_ttl: number;
    network_dns_cache_max_ttl: number;
    is_network_use_custom_dns_resolver: boolean;
    network_custom_dns_resolver_ipv4_primary: string;
    network_custom_dns_resolver_ipv4_secondary: string;
    network_custom_dns_resolver_ipv6_primary: string;
    network_custom_dns_resolver_ipv6_secondary: string;
    is_network_force_ipv4_resolution: boolean;
    is_network_api_request_timeout_secs: number;
}

export interface NetworkPolicy {
    cache: boolean;
    minTtl: number;
    maxTtl: number;
    customDns: boolean;
    servers: string[];
    forceIpv4: boolean;
    timeoutMs: number;
}

/**
 * Validate persisted settings before passing them to Node's DNS and socket APIs.
 *
 * @param settings - The network columns from the current instance configuration.
 *
 * @returns The resolver and timeout policy for an isolated network runtime.
 *
 * @throws {Error} If the saved bounds or DNS server addresses are invalid.
 */
export const networkPolicy = (settings: NetworkSettings): NetworkPolicy => {
    const {
        network_dns_cache_min_ttl: minTtl,
        network_dns_cache_max_ttl: maxTtl,
        is_network_api_request_timeout_secs: timeout,
    } = settings;
    // Preserve the unlimited maximum TTL sentinel while bounding finite values
    if (
        !Number.isInteger(minTtl) ||
        minTtl < 0 ||
        minTtl > MAX_CACHE_TTL_SECONDS ||
        !Number.isInteger(maxTtl) ||
        maxTtl < -1 ||
        maxTtl > MAX_CACHE_TTL_SECONDS ||
        (maxTtl !== -1 && maxTtl < minTtl) ||
        !Number.isInteger(timeout) ||
        timeout < 1 ||
        timeout > MAX_REQUEST_TIMEOUT_SECONDS
    )
        throw new Error(
            "Invalid instance network timeout or DNS cache settings.",
        );

    // Treat blank resolver slots as unset and verify each address family
    const ipv4 = [
        settings.network_custom_dns_resolver_ipv4_primary,
        settings.network_custom_dns_resolver_ipv4_secondary,
    ]
        .map((value) => value.trim())
        .filter(Boolean);
    const ipv6 = [
        settings.network_custom_dns_resolver_ipv6_primary,
        settings.network_custom_dns_resolver_ipv6_secondary,
    ]
        .map((value) => value.trim())
        .filter(Boolean);
    if (
        ipv4.some((address) => isIP(address) !== 4) ||
        ipv6.some((address) => isIP(address) !== 6)
    )
        throw new Error("Invalid instance DNS server address.");

    // Drop unusable and duplicate addresses before configuring a custom resolver
    const forceIpv4 = settings.is_network_force_ipv4_resolution;
    const customDns = settings.is_network_use_custom_dns_resolver;
    const servers = [...new Set(forceIpv4 ? ipv4 : [...ipv4, ...ipv6])];
    if (customDns && servers.length === 0)
        throw new Error("Custom DNS requires a compatible DNS server address.");

    return {
        cache: settings.is_network_use_dns_cache,
        minTtl,
        maxTtl,
        customDns,
        servers: customDns ? servers : [],
        forceIpv4,
        timeoutMs: timeout * 1000,
    };
};
