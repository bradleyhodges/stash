import { isIP } from "node:net";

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

/** Validate persisted settings again before they reach Node's DNS and socket APIs. */
export function networkPolicy(settings: NetworkSettings): NetworkPolicy {
    const {
        network_dns_cache_min_ttl: minTtl,
        network_dns_cache_max_ttl: maxTtl,
        is_network_api_request_timeout_secs: timeout,
    } = settings;
    if (
        !Number.isInteger(minTtl) ||
        minTtl < 0 ||
        minTtl > 86_400 ||
        !Number.isInteger(maxTtl) ||
        maxTtl < -1 ||
        maxTtl > 86_400 ||
        (maxTtl !== -1 && maxTtl < minTtl) ||
        !Number.isInteger(timeout) ||
        timeout < 1 ||
        timeout > 300
    ) {
        throw new Error(
            "Invalid instance network timeout or DNS cache settings.",
        );
    }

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
    ) {
        throw new Error("Invalid instance DNS server address.");
    }

    const forceIpv4 = settings.is_network_force_ipv4_resolution;
    const customDns = settings.is_network_use_custom_dns_resolver;
    const servers = [...new Set(forceIpv4 ? ipv4 : [...ipv4, ...ipv6])];
    if (customDns && servers.length === 0) {
        throw new Error("Custom DNS requires a compatible DNS server address.");
    }

    return {
        cache: settings.is_network_use_dns_cache,
        minTtl,
        maxTtl,
        customDns,
        servers: customDns ? servers : [],
        forceIpv4,
        timeoutMs: timeout * 1000,
    };
}
