import fs from "fs";
import path from "path";

import internal from "./internal.json" with { type: "json" };
import reserved from "./reserved.json" with { type: "json" };

const directoryPath = "./domains";
const outputDir = "./raw-api";
const domainsOutputDir = path.join(outputDir, "v2", "domains");

if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
}
if (!fs.existsSync(domainsOutputDir)) {
    fs.mkdirSync(domainsOutputDir, { recursive: true });
}

function writeDomainFile(entry) {
    fs.writeFileSync(
        path.join(domainsOutputDir, `${entry.subdomain}.json`),
        JSON.stringify(entry)
    );
}

const v2 = [];

for (const subdomain of internal) {
    const entry = {
        domain: `${subdomain}.is-a.dev`,
        subdomain: subdomain,
        owner: { username: "is-a-dev" },
        records: { CNAME: "internal.is-a.dev" },
        internal: true
    };
    v2.push(entry);
    writeDomainFile(entry);
}

for (const subdomain of reserved) {
    const entry = {
        domain: `${subdomain}.is-a.dev`,
        subdomain: subdomain,
        owner: { username: "is-a-dev" },
        records: { URL: "https://is-a.dev/reserved" },
        reserved: true
    };
    v2.push(entry);
    writeDomainFile(entry);
}

async function processDomainFile(file) {
    const filePath = path.join(directoryPath, file);
    const data = await new Promise((resolve, reject) => {
        fs.readFile(filePath, "utf8", (error, contents) => {
            if (error) {
                reject(error);
                return;
            }
            resolve(contents);
        });
    });
    const item = JSON.parse(data);

    if (!item || typeof item !== "object" || Array.isArray(item)) {
        throw new Error("Expected the file contents to be an object");
    }
    if (!item.owner || typeof item.owner !== "object" || Array.isArray(item.owner)) {
        throw new Error("Expected an owner object");
    }
    if (!item.records || typeof item.records !== "object" || Array.isArray(item.records)) {
        throw new Error("Expected a records object");
    }

    const name = path.parse(file).name;

    item.domain = `${name}.is-a.dev`;
    item.subdomain = name;
    delete item.owner.email;

    const itemV2 = {
        domain: item.domain,
        subdomain: item.subdomain,
        owner: item.owner,
        records: item.records
    };
    if (item.redirect_config) itemV2.redirect_config = item.redirect_config;
    if (item.proxied) itemV2.proxied = item.proxied;

    return itemV2;
}

async function main() {
    const files = (await fs.promises.readdir(directoryPath)).filter((file) => file.endsWith(".json"));
    const failures = [];

    await Promise.all(
        files.map(async (file) => {
            try {
                const entry = await processDomainFile(file);
                v2.push(entry);
                writeDomainFile(entry);
            } catch (error) {
                failures.push(
                    new Error(`Failed to process ${path.join(directoryPath, file)}: ${error.message}`, { cause: error })
                );
            }
        })
    );

    if (failures.length) {
        for (const error of failures) {
            console.error(error);
        }
        process.exitCode = 1;
        return;
    }

    v2.sort((a, b) => a.domain.localeCompare(b.subdomain));
    await fs.promises.writeFile(path.join(outputDir, "v2.json"), JSON.stringify(v2));
}

main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
