import assert from "node:assert/strict";
import { test } from "node:test";

import {
    applyEnvironmentOverrides,
    publicInstanceConfig,
} from "../instance-config/resolve";
import {
    instanceConfigPatchSchema,
    instanceConfigSchema,
} from "../instance-config/schema";

test("diagnostic preferences default on and can be disabled independently", () => {
    const values = instanceConfigSchema.parse({});
    assert.equal(values.is_automatic_issue_reporting_enabled, true);
    assert.equal(values.is_anonymous_telemetry_enabled, true);

    // A partial save must leave the other preference untouched
    const patch = instanceConfigPatchSchema.parse({
        version: 1,
        values: { is_anonymous_telemetry_enabled: false },
    });
    assert.deepEqual(patch.values, { is_anonymous_telemetry_enabled: false });

    // The administrator sees the effective value and lock for each deployment override
    const state = publicInstanceConfig(
        { version: 1, updated_at: "", values },
        { STASH_IS_AUTOMATIC_ISSUE_REPORTING_ENABLED: "false" },
    );
    assert.equal(state.values.is_automatic_issue_reporting_enabled, false);
    assert.equal(state.overrides.is_automatic_issue_reporting_enabled, true);
    assert.equal(state.values.is_anonymous_telemetry_enabled, true);
    assert.equal(state.overrides.is_anonymous_telemetry_enabled, false);
    assert.equal(
        applyEnvironmentOverrides(values, {
            STASH_IS_ANONYMOUS_TELEMETRY_ENABLED: "false",
        }).is_anonymous_telemetry_enabled,
        false,
    );
});

test("shared logos default on and explicit environment false overrides storage", () => {
    const defaults = instanceConfigSchema.parse({});
    assert.equal(defaults.is_logo_contribution_enabled, true);
    assert.equal(
        applyEnvironmentOverrides(defaults, {
            STASH_IS_LOGO_CONTRIBUTION_ENABLED: "false",
        }).is_logo_contribution_enabled,
        false,
    );
    assert.deepEqual(
        instanceConfigPatchSchema.parse({
            version: 1,
            values: { is_logo_contribution_enabled: false },
        }).values,
        { is_logo_contribution_enabled: false },
    );
});

test("display formats default correctly and accept only the supported exact overrides", () => {
    const defaults = instanceConfigSchema.parse({});
    assert.equal(defaults.date_format, "DD/MM/YYYY");
    assert.equal(defaults.time_format, "h:mm a");
    const changed = applyEnvironmentOverrides(defaults, {
        STASH_DATE_FORMAT: "MM/DD/YYYY",
        STASH_TIME_FORMAT: "HH:mm",
    });
    assert.equal(changed.date_format, "MM/DD/YYYY");
    assert.equal(changed.time_format, "HH:mm");
    assert.deepEqual(
        instanceConfigPatchSchema.parse({
            version: 1,
            values: { date_format: "MM/DD/YYYY", time_format: "HH:mm" },
        }).values,
        { date_format: "MM/DD/YYYY", time_format: "HH:mm" },
    );
    for (const values of [
        { date_format: "YYYY-MM-DD" },
        { time_format: "HH:mm:ss" },
    ]) {
        assert.equal(instanceConfigSchema.safeParse(values).success, false);
    }
    assert.throws(
        () =>
            applyEnvironmentOverrides(defaults, {
                STASH_DATE_FORMAT: "unsupported",
            }),
        /STASH_DATE_FORMAT/,
    );
});

test("optional integration switches preserve credentials and environment false overrides enabled storage", () => {
    const stored = instanceConfigSchema.parse({
        is_openai_api_enabled: true,
        openai_api_key: "saved",
    });
    const effective = applyEnvironmentOverrides(stored, {
        STASH_IS_OPENAI_API_ENABLED: "false",
    });
    assert.equal(effective.is_openai_api_enabled, false);
    assert.equal(effective.openai_api_key, "saved");
    assert.equal(
        instanceConfigSchema.parse({}).is_coinmarketcap_api_enabled,
        false,
    );
    const patch = instanceConfigPatchSchema.parse({
        version: 1,
        values: { is_goldapi_api_enabled: false },
    });
    assert.deepEqual(patch.values, { is_goldapi_api_enabled: false });
});

test("Redbark is mandatory in stored settings, edits and environment overrides", () => {
    const stored = instanceConfigSchema.parse({});
    assert.equal(stored.is_redbark_api_enabled, true);
    assert.equal(
        instanceConfigSchema.safeParse({ is_redbark_api_enabled: false })
            .success,
        false,
    );
    assert.equal(
        instanceConfigPatchSchema.safeParse({
            version: 0,
            values: { is_redbark_api_enabled: false },
        }).success,
        false,
    );
    assert.throws(
        () =>
            applyEnvironmentOverrides(stored, {
                STASH_IS_REDBARK_API_ENABLED: "false",
            }),
        /STASH_IS_REDBARK_API_ENABLED/,
    );
});

test("a partial save never fills defaults or clears omitted credentials", () => {
    const patch = instanceConfigPatchSchema.parse({
        version: 3,
        values: { instance_name: "Family" },
    });
    assert.deepEqual(patch.values, { instance_name: "Family" });
});

test("environment values override saved settings including false, zero and empty secrets", () => {
    const stored = instanceConfigSchema.parse({
        redbark_api_key: "saved",
        is_digest_enabled: true,
    });
    const result = applyEnvironmentOverrides(stored, {
        STASH_REDBARK_API_KEY: "",
        STASH_IS_DIGEST_ENABLED: "false",
        STASH_NETWORK_DNS_CACHE_MIN_TTL: "0",
        STASH_DIGEST_HOUR: "0",
    });
    assert.equal(result.redbark_api_key, "");
    assert.equal(result.is_digest_enabled, false);
    assert.equal(result.digest_hour, 0);
    assert.equal(result.network_dns_cache_min_ttl, 0);
    assert.equal(stored.redbark_api_key, "saved");
});

test("invalid environment input fails with only the field name, never its value", () => {
    const stored = instanceConfigSchema.parse({});
    for (const [key, value] of Object.entries({
        STASH_DIGEST_HOUR: "secret-value",
        STASH_IS_DIGEST_ENABLED: "1",
        STASH_NETWORK_DNS_CACHE_MAX_TTL: "1.1",
    })) {
        assert.throws(
            () => applyEnvironmentOverrides(stored, { [key]: value }),
            (error: unknown) => {
                assert.ok(error instanceof Error);
                assert.ok(error.message.includes(key));
                assert.ok(!error.message.includes(value));

                return true;
            },
        );
    }
});

test("admin response masks saved and overridden secrets", () => {
    const stored = instanceConfigSchema.parse({
        redbark_api_key: "saved-secret",
        stash_pro_product_key: "license-secret",
    });
    const publicState = publicInstanceConfig(
        { version: 3, updated_at: "2026-10-23T00:00:00Z", values: stored },
        { STASH_REDBARK_API_KEY: "environment-secret" },
    );
    const serialized = JSON.stringify(publicState);
    for (const value of [
        "saved-secret",
        "license-secret",
        "environment-secret",
    ])
        assert.ok(!serialized.includes(value));
    assert.equal(publicState.secrets.redbark_api_key.configured, true);
    assert.equal(publicState.secrets.redbark_api_key.saved, true);
    assert.equal(publicState.overrides.redbark_api_key, true);
    assert.equal("redbark_api_key" in publicState.values, false);
    assert.equal("stash_pro_product_key" in publicState.values, false);
    assert.deepEqual(publicState.secrets.stash_pro_product_key, {
        configured: true,
        saved: true,
    });
});

test("product key environment overrides remain secret, including an explicit empty override", () => {
    const stored = {
        version: 1,
        updated_at: "2026-10-28T00:00:00Z",
        values: instanceConfigSchema.parse({
            stash_pro_product_key: "saved-product-key",
        }),
    };
    for (const value of ["environment-product-key", ""]) {
        const environment = { STASH_STASH_PRO_PRODUCT_KEY: value };
        assert.equal(
            applyEnvironmentOverrides(stored.values, environment)
                .stash_pro_product_key,
            value,
        );
        const state = publicInstanceConfig(stored, environment);
        assert.equal("stash_pro_product_key" in state.values, false);
        assert.deepEqual(state.secrets.stash_pro_product_key, {
            configured: !!value,
            saved: true,
        });
        assert.equal(state.overrides.stash_pro_product_key, true);
        assert.ok(!JSON.stringify(state).includes("saved-product-key"));
        assert.ok(!JSON.stringify(state).includes("environment-product-key"));
    }
});

test("schema rejects invalid DNS families and TTL bounds", () => {
    assert.equal(
        instanceConfigSchema.safeParse({
            network_custom_dns_resolver_ipv4_primary: "https://dns.example",
        }).success,
        false,
    );
    assert.equal(
        instanceConfigSchema.safeParse({
            network_custom_dns_resolver_ipv6_primary: "1.1.1.1",
        }).success,
        false,
    );
    assert.equal(
        instanceConfigSchema.safeParse({
            network_dns_cache_min_ttl: 100,
            network_dns_cache_max_ttl: 30,
        }).success,
        false,
    );
    assert.equal(
        instanceConfigSchema.safeParse({
            is_network_use_custom_dns_resolver: true,
            network_custom_dns_resolver_ipv4_primary: "",
            network_custom_dns_resolver_ipv4_secondary: "",
            network_custom_dns_resolver_ipv6_primary: "",
            network_custom_dns_resolver_ipv6_secondary: "",
        }).success,
        false,
    );
});

test("instance settings validate currency, URL origin and timezone", () => {
    for (const input of [
        { currency: "AAA" },
        { instance_url: "javascript:alert(1)" },
        { instance_url: "https://example.com/path" },
        { timezone: "Not/AZone" },
    ])
        assert.equal(instanceConfigSchema.safeParse(input).success, false);
    assert.equal(
        instanceConfigSchema.parse({ instance_url: "http://stash.local:3000" })
            .instance_url,
        "http://stash.local:3000",
    );
});
