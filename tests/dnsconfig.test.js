import t from "ava";
import fs from "fs-extra";
import path from "path";
import vm from "vm";

import internalDomains from "../util/internal.json" with { type: "json" };
import reservedDomains from "../util/reserved.json" with { type: "json" };

const dnsconfig = fs.readFileSync(path.resolve("dnsconfig.js"), "utf8");

// Records are collected as plain objects so the generated zone can be inspected.
function record(type, name, extra) {
    return Object.assign({ type: type, name: name }, extra);
}

// Runs dnsconfig.js against the given domain files with DNSControl's globals stubbed out.
function buildZone(t, domains) {
    const files = Object.fromEntries(
        Object.entries(domains).map(([subdomain, data]) => [`./domains/${subdomain}.json`, data])
    );

    const zones = [];

    const context = {
        CF_PROXY_ON: "on",
        CF_PROXY_OFF: "off",
        NewRegistrar: (name) => ({ registrar: name }),
        NewDnsProvider: (name) => ({ provider: name }),
        DnsProvider: (provider) => ({ dnsProvider: provider }),
        IP: (address) => ({ ip: address }),
        glob: (filesPath, recursive, extension) => {
            t.is(filesPath, "./domains");
            t.true(recursive);
            t.is(extension, ".json");

            return Object.keys(files);
        },
        require: (file) => {
            if (file === "./util/internal.json") return internalDomains;
            if (file === "./util/reserved.json") return reservedDomains;
            if (file in files) return files[file];

            throw new Error(`Unexpected require: ${file}`);
        },
        A: (name, ip, proxy) => record("A", name, { ip: ip.ip, proxy: proxy }),
        AAAA: (name, value, proxy) => record("AAAA", name, { value: value, proxy: proxy }),
        ALIAS: (name, value, proxy) => record("ALIAS", name, { value: value, proxy: proxy }),
        CAA: (name, tag, value) => record("CAA", name, { tag: tag, value: value }),
        DS: (name, keyTag, algorithm, digestType, digest) =>
            record("DS", name, {
                keyTag: keyTag,
                algorithm: algorithm,
                digestType: digestType,
                digest: digest
            }),
        MX: (name, priority, target) => record("MX", name, { priority: priority, target: target }),
        NS: (name, value) => record("NS", name, { value: value }),
        SRV: (name, priority, weight, port, target) =>
            record("SRV", name, { priority: priority, weight: weight, port: port, target: target }),
        TLSA: (name, usage, selector, matchingType, certificate) =>
            record("TLSA", name, {
                usage: usage,
                selector: selector,
                matchingType: matchingType,
                certificate: certificate
            }),
        TXT: (name, value) => record("TXT", name, { value: value }),
        IGNORE: (name, types) => ({ ignore: name, types: types }),
        D: (domain, registrar, dnsProvider, records, ignored) => {
            zones.push({ domain: domain, registrar: registrar, dnsProvider: dnsProvider, records, ignored });
        }
    };

    vm.runInNewContext(dnsconfig, context, { filename: "dnsconfig.js" });

    t.is(zones.length, 1, "dnsconfig.js must define exactly one zone");

    return zones[0];
}

// Records generated for domains that are not part of the test fixtures.
function recordsFor(zone, subdomain) {
    return zone.records.filter((r) => r.name === subdomain);
}

t("The zone is defined for is-a.dev using Cloudflare", (t) => {
    const zone = buildZone(t, {});

    t.is(zone.domain, "is-a.dev");
    t.deepEqual(zone.registrar, { registrar: "none" });
    t.deepEqual(zone.dnsProvider, { dnsProvider: { provider: "cloudflare" } });
});

t("A records are generated for every address", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { A: ["1.1.1.1", "8.8.8.8"] } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "A", name: "unit-test-fixture", ip: "1.1.1.1", proxy: "off" },
        { type: "A", name: "unit-test-fixture", ip: "8.8.8.8", proxy: "off" }
    ]);
});

t("AAAA records are generated for every address", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { AAAA: ["::1"] } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [{ type: "AAAA", name: "unit-test-fixture", value: "::1", proxy: "off" }]);
});

t("Proxied domains generate records with the Cloudflare proxy enabled", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": { proxied: true, records: { A: ["1.1.1.1"], AAAA: ["::1"], CNAME: "example.github.io" } }
    });

    t.deepEqual(
        recordsFor(zone, "unit-test-fixture").map((r) => r.proxy),
        ["on", "on", "on"]
    );
});

t("CAA records keep their tag and value", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": { records: { CAA: [{ flags: 0, tag: "issue", value: "letsencrypt.org" }] } }
    });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "CAA", name: "unit-test-fixture", tag: "issue", value: "letsencrypt.org" }
    ]);
});

t("CNAME records are flattened into ALIAS records", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { CNAME: "example.github.io" } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "ALIAS", name: "unit-test-fixture", value: "example.github.io.", proxy: "off" }
    ]);
});

t("DS records keep all of their fields", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": {
            records: {
                DS: [{ key_tag: 1234, algorithm: 13, digest_type: 2, digest: "ABCDEF" }]
            }
        }
    });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "DS", name: "unit-test-fixture", keyTag: 1234, algorithm: 13, digestType: 2, digest: "ABCDEF" }
    ]);
});

t("MX records given as strings are prioritised by their position", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { MX: ["mx1.example.com", "mx2.example.com"] } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "MX", name: "unit-test-fixture", priority: 10, target: "mx1.example.com." },
        { type: "MX", name: "unit-test-fixture", priority: 11, target: "mx2.example.com." }
    ]);
});

t("MX records given as objects keep their own priority", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": { records: { MX: [{ priority: 20, target: "mx.example.com" }] } }
    });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "MX", name: "unit-test-fixture", priority: 20, target: "mx.example.com." }
    ]);
});

t("NS records are generated for every nameserver", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { NS: ["ns1.example.com", "ns2.example.com"] } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "NS", name: "unit-test-fixture", value: "ns1.example.com." },
        { type: "NS", name: "unit-test-fixture", value: "ns2.example.com." }
    ]);
});

t("SRV records keep all of their fields", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": {
            records: { SRV: [{ priority: 1, weight: 5, port: 25565, target: "srv.example.com" }] }
        }
    });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        {
            type: "SRV",
            name: "unit-test-fixture",
            priority: 1,
            weight: 5,
            port: 25565,
            target: "srv.example.com."
        }
    ]);
});

t("TLSA records keep all of their fields", (t) => {
    const zone = buildZone(t, {
        "unit-test-fixture": {
            records: {
                TLSA: [{ usage: 3, selector: 1, matching_type: 1, certificate: "ABCDEF" }]
            }
        }
    });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        {
            type: "TLSA",
            name: "unit-test-fixture",
            usage: 3,
            selector: 1,
            matchingType: 1,
            certificate: "ABCDEF"
        }
    ]);
});

t("Short TXT records are quoted", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { TXT: "hello world" } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [{ type: "TXT", name: "unit-test-fixture", value: '"hello world"' }]);
});

t("TXT records longer than 255 characters are left unquoted", (t) => {
    const value = "a".repeat(256);
    const zone = buildZone(t, { "unit-test-fixture": { records: { TXT: value } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [{ type: "TXT", name: "unit-test-fixture", value: value }]);
});

t("TXT records given as arrays generate one record each", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { TXT: ["one", "two"] } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "TXT", name: "unit-test-fixture", value: '"one"' },
        { type: "TXT", name: "unit-test-fixture", value: '"two"' }
    ]);
});

t("URL records are served by the proxied redirect worker", (t) => {
    const zone = buildZone(t, { "unit-test-fixture": { records: { URL: "https://example.com" } } });

    t.deepEqual(recordsFor(zone, "unit-test-fixture"), [
        { type: "A", name: "unit-test-fixture", ip: "192.0.2.1", proxy: "on" }
    ]);
});

t("Reserved subdomains are served by the proxied redirect worker", (t) => {
    const zone = buildZone(t, {});

    reservedDomains.forEach((subdomain) => {
        t.deepEqual(recordsFor(zone, subdomain), [
            { type: "A", name: subdomain, ip: "192.0.2.1", proxy: "on" }
        ]);
    });
});

t("A TXT record tracks when the zone was last updated", (t) => {
    const before = Date.now();
    const zone = buildZone(t, {});
    const after = Date.now();

    const records = recordsFor(zone, "_zone-updated");

    t.is(records.length, 1);

    const timestamp = Number(records[0].value.replaceAll('"', ""));

    t.true(timestamp >= before && timestamp <= after);
});

t("Internal subdomains are ignored so they are not managed by DNSControl", (t) => {
    const zone = buildZone(t, {});
    const ignored = zone.ignored.map((i) => i.ignore);

    internalDomains.forEach((subdomain) => {
        t.true(ignored.includes(subdomain), `${subdomain} is not ignored`);
    });
});

t("Externally managed records are ignored", (t) => {
    const zone = buildZone(t, {});

    t.deepEqual(
        zone.ignored.filter((i) => !internalDomains.includes(i.ignore)),
        [
            { ignore: "\\*", types: "A" },
            { ignore: "*._domainkey", types: "TXT" },
            { ignore: "@", types: "*" },
            { ignore: "_acme-challenge", types: "TXT" },
            { ignore: "_discord", types: "TXT" },
            { ignore: "_dmarc", types: "TXT" },
            { ignore: "_gh-is-a-dev-o", types: "TXT" },
            { ignore: "_gh-is-a-dev-o.**", types: "TXT" },
            { ignore: "_github-pages-challenge-is-a-dev", types: "TXT" },
            { ignore: "_github-pages-challenge-is-a-dev.**", types: "TXT" },
            { ignore: "_psl", types: "TXT" }
        ]
    );
});
