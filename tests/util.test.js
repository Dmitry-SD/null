import t from "ava";
import fs from "fs-extra";
import path from "path";

import disallowedCNAMEs from "../util/disallowed-cnames.json" with { type: "json" };
import internalDomains from "../util/internal.json" with { type: "json" };
import reservedDomains from "../util/reserved.json" with { type: "json" };
import trustedUsers from "../util/trusted.json" with { type: "json" };

const subdomainRegex = /^[a-z0-9._-]+$/;
const trustedUserFields = { username: "string", id: "number" };
const optionalTrustedUserFields = { admin: "boolean" };

const domainsPath = path.resolve("domains");
const files = fs.readdirSync(domainsPath).filter((file) => file.endsWith(".json"));

const subdomainLists = {
    "internal.json": internalDomains,
    "reserved.json": reservedDomains
};

Object.entries(subdomainLists).forEach(([file, list]) => {
    t(`${file} only contains lowercase subdomains`, (t) => {
        list.forEach((subdomain) => {
            t.is(typeof subdomain, "string", `${file}: "${subdomain}" is not a string`);
            t.regex(subdomain, subdomainRegex, `${file}: "${subdomain}" is not a valid subdomain`);
        });
    });

    t(`${file} does not contain duplicates`, (t) => {
        t.deepEqual(list, Array.from(new Set(list)), `${file}: Contains duplicate entries`);
    });
});

t("internal.json and reserved.json do not overlap", (t) => {
    const overlap = internalDomains.filter((subdomain) => reservedDomains.includes(subdomain));

    t.deepEqual(overlap, [], "Subdomains cannot be both internal and reserved");
});

t("Internal subdomains are not registered in the domains directory", (t) => {
    internalDomains.forEach((subdomain) => {
        t.false(files.includes(`${subdomain}.json`), `internal.json: ${subdomain}.json must not exist`);
    });
});

t("Trusted users have a username and a numeric ID", (t) => {
    trustedUsers.forEach((user) => {
        Object.entries(trustedUserFields).forEach(([field, type]) => {
            t.is(typeof user[field], type, `trusted.json: ${user.username}: "${field}" must be a ${type}`);
        });

        Object.entries(optionalTrustedUserFields).forEach(([field, type]) => {
            if (field in user) {
                t.is(typeof user[field], type, `trusted.json: ${user.username}: "${field}" must be a ${type}`);
            }
        });

        Object.keys(user).forEach((field) => {
            t.true(
                field in trustedUserFields || field in optionalTrustedUserFields,
                `trusted.json: ${user.username}: "${field}" is not an allowed field`
            );
        });

        t.true(Number.isInteger(user.id) && user.id > 0, `trusted.json: ${user.username}: Invalid user ID`);
    });
});

t("Trusted users are unique", (t) => {
    const ids = trustedUsers.map((user) => user.id);
    const usernames = trustedUsers.map((user) => user.username.toLowerCase());

    t.is(ids.length, new Set(ids).size, "trusted.json: Contains duplicate user IDs");
    t.is(usernames.length, new Set(usernames).size, "trusted.json: Contains duplicate usernames");
});

t("Disallowed CNAMEs are lowercase suffixes", (t) => {
    disallowedCNAMEs.forEach((cname) => {
        t.is(typeof cname, "string", `disallowed-cnames.json: "${cname}" is not a string`);
        t.is(cname, cname.toLowerCase(), `disallowed-cnames.json: "${cname}" is not lowercase`);
        t.true(cname.startsWith("."), `disallowed-cnames.json: "${cname}" must start with a "."`);
    });
});

t("disallowed-cnames.json does not contain duplicates", (t) => {
    t.deepEqual(
        disallowedCNAMEs,
        Array.from(new Set(disallowedCNAMEs)),
        "disallowed-cnames.json: Contains duplicate entries"
    );
});
