import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

import internal from "./internal.json" with { type: "json" };
import reserved from "./reserved.json" with { type: "json" };

const directoryPath = "./domains";
const outputDir = "./raw-api";
const domainsOutputDir = path.join(outputDir, "v2", "domains");

export function buildInternalEntry(subdomain) {
    return {
        domain: `${subdomain}.is-a.dev`,
        subdomain: subdomain,
        owner: { username: "is-a-dev" },
        records: { CNAME: "internal.is-a.dev" },
        internal: true
    };
}

export function buildReservedEntry(subdomain) {
    return {
        domain: `${subdomain}.is-a.dev`,
        subdomain: subdomain,
        owner: { username: "is-a-dev" },
        records: { URL: "https://is-a.dev/reserved" },
        reserved: true
    };
}

export function buildDomainEntry(subdomain, data) {
    const owner = { ...data.owner };
    delete owner.email;

    const entry = {
        domain: `${subdomain}.is-a.dev`,
        subdomain: subdomain,
        owner: owner,
        records: data.records
    };

    if (data.redirect_config) entry.redirect_config = data.redirect_config;
    if (data.proxied) entry.proxied = data.proxied;

    return entry;
}

export function sortEntries(entries) {
    return entries.sort((a, b) => a.domain.localeCompare(b.subdomain));
}

function writeDomainFile(entry) {
    fs.writeFileSync(path.join(domainsOutputDir, `${entry.subdomain}.json`), JSON.stringify(entry));
}

function main() {
    if (!fs.existsSync(outputDir)) {
        fs.mkdirSync(outputDir, { recursive: true });
    }
    if (!fs.existsSync(domainsOutputDir)) {
        fs.mkdirSync(domainsOutputDir, { recursive: true });
    }

    const v2 = [];

    for (const subdomain of internal) {
        const entry = buildInternalEntry(subdomain);
        v2.push(entry);
        writeDomainFile(entry);
    }

    for (const subdomain of reserved) {
        const entry = buildReservedEntry(subdomain);
        v2.push(entry);
        writeDomainFile(entry);
    }

    fs.readdir(directoryPath, function (err, files) {
        if (err) throw err;

        let processedCount = 0;

        files.forEach(function (file) {
            const filePath = path.join(directoryPath, file);

            fs.readFile(filePath, "utf8", (err, data) => {
                if (err) throw err;

                const item = buildDomainEntry(path.parse(file).name, JSON.parse(data));

                v2.push(item);
                writeDomainFile(item);

                processedCount++;
                if (processedCount === files.length) {
                    sortEntries(v2);
                    fs.writeFile(path.join(outputDir, "v2.json"), JSON.stringify(v2), (err) => {
                        if (err) throw err;
                    });
                }
            });
        });
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    main();
}
