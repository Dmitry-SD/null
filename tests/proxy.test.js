import t from "ava";
import { domainFiles as files, getDomainData } from "./helpers.js";

const requiredRecordsToProxy = new Set(["A", "AAAA", "CNAME"]);

function matchesDisallowedValue(pattern, value) {
    return pattern.startsWith("*.") ? value.endsWith(pattern.slice(2)) : value === pattern;
}

function validateProxiedRecords(t, data, file) {
    const recordTypes = Array.from(requiredRecordsToProxy).join(", ");

    // Forcefully stop raw.is-a.dev from being proxied
    if (file === "raw.json") {
        t.true(!data.proxied, `${file}: raw.is-a.dev cannot be proxied`);
        return;
    }

    if (data.proxied) {
        const hasProxiedRecord = Object.keys(data.records).some((key) => requiredRecordsToProxy.has(key));

        t.true(
            hasProxiedRecord,
            `${file}: Proxied is true but there are no records that can be proxied (${recordTypes} expected)`
        );
    }
}

t("Domains with proxy enabled must have at least one proxy-able record", (t) => {
    files.forEach((file) => {
        const data = getDomainData(file);

        validateProxiedRecords(t, data, file);
    });
});

const disallowedRecords = [
    {
        type: "CNAME",
        value: "*.onrender.com"
    }
];

t("Domains with specific records must not have proxy enabled", (t) => {
    files.forEach((file) => {
        const data = getDomainData(file);

        if (data.proxied) {
            disallowedRecords.forEach((record) => {
                let recordExists = false;

                if (!data.records[record.type]) {
                    t.pass();
                    return;
                } else if (Array.isArray(data.records[record.type])) {
                    recordExists = data.records[record.type].some((r) => matchesDisallowedValue(record.value, r));
                } else {
                    recordExists = matchesDisallowedValue(record.value, data.records[record.type]);
                }

                t.false(
                    recordExists,
                    `${file}: Records matching \`${record.type}: "${record.value}"\` cannot be proxied`
                );
            });
        }
    });
});
