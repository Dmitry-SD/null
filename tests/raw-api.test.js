import t from "ava";

import { buildDomainEntry, buildInternalEntry, buildReservedEntry, sortEntries } from "../util/raw-api.js";

t("Internal entries are marked internal and point at internal.is-a.dev", (t) => {
    const entry = buildInternalEntry("internal-example");

    t.deepEqual(entry, {
        domain: "internal-example.is-a.dev",
        subdomain: "internal-example",
        owner: { username: "is-a-dev" },
        records: { CNAME: "internal.is-a.dev" },
        internal: true
    });
});

t("Reserved entries are marked reserved and redirect to the reserved page", (t) => {
    const entry = buildReservedEntry("reserved-example");

    t.deepEqual(entry, {
        domain: "reserved-example.is-a.dev",
        subdomain: "reserved-example",
        owner: { username: "is-a-dev" },
        records: { URL: "https://is-a.dev/reserved" },
        reserved: true
    });
});

t("Domain entries expose the domain, subdomain, owner and records", (t) => {
    const entry = buildDomainEntry("example", {
        owner: { username: "example-user" },
        records: { A: ["1.1.1.1"] }
    });

    t.deepEqual(entry, {
        domain: "example.is-a.dev",
        subdomain: "example",
        owner: { username: "example-user" },
        records: { A: ["1.1.1.1"] }
    });
});

t("Domain entries never expose the owner's email address", (t) => {
    const data = {
        owner: { username: "example-user", email: "example@example.com" },
        records: { CNAME: "example.github.io" }
    };

    const entry = buildDomainEntry("example", data);

    t.false("email" in entry.owner);
    t.is(data.owner.email, "example@example.com", "The source data must not be mutated");
});

t("Domain entries drop fields that are not part of the API", (t) => {
    const entry = buildDomainEntry("example", {
        owner: { username: "example-user" },
        records: { CNAME: "example.github.io" },
        description: "Should not be exposed",
        internal: true,
        reserved: true
    });

    t.deepEqual(Object.keys(entry), ["domain", "subdomain", "owner", "records"]);
});

t("Domain entries keep redirect_config and proxied when present", (t) => {
    const entry = buildDomainEntry("example", {
        owner: { username: "example-user" },
        records: { CNAME: "example.github.io" },
        redirect_config: { redirect_paths: true },
        proxied: true
    });

    t.deepEqual(entry.redirect_config, { redirect_paths: true });
    t.true(entry.proxied);
});

t("Domain entries omit proxied when it is false", (t) => {
    const entry = buildDomainEntry("example", {
        owner: { username: "example-user" },
        records: { CNAME: "example.github.io" },
        proxied: false
    });

    t.false("proxied" in entry);
});

t("Nested subdomains keep their full name", (t) => {
    const entry = buildDomainEntry("blog.example", {
        owner: { username: "example-user" },
        records: { CNAME: "example.github.io" }
    });

    t.is(entry.domain, "blog.example.is-a.dev");
    t.is(entry.subdomain, "blog.example");
});

t("Entries are sorted alphabetically in place", (t) => {
    const subdomains = ["cherry", "apple", "_vercel.adnan-khan", "_vercel.adnan", "banana", "blog.apple"];
    const entries = subdomains.map((subdomain) =>
        buildDomainEntry(subdomain, { owner: { username: "example-user" }, records: {} })
    );

    const sorted = sortEntries(entries);

    t.is(sorted, entries);
    t.deepEqual(
        sorted.map((entry) => entry.domain),
        [...subdomains.map((subdomain) => `${subdomain}.is-a.dev`)].sort((a, b) => a.localeCompare(b))
    );
});
