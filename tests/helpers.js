import fs from "fs-extra";
import path from "path";

export const domainsPath = path.resolve("domains");
export const allDomainFiles = fs.readdirSync(domainsPath);
export const domainFiles = allDomainFiles.filter((file) => file.endsWith(".json"));

const domainCache = {};

export function getDomainData(input) {
    const file = input.endsWith(".json") ? input : `${input}.json`;

    if (domainCache[file]) {
        return domainCache[file];
    }

    try {
        const data = fs.readJsonSync(path.join(domainsPath, file));
        domainCache[file] = data;
        return data;
    } catch (error) {
        throw new Error(`Failed to read JSON for ${input}: ${error.message}`);
    }
}

export function subdomainOf(file) {
    return file.replace(/\.json$/, "");
}

export const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
export const hostnameRegex = /^(?=.{1,253}$)(?:(?:[_a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)\.)+[a-zA-Z]{2,63}$/;
export const ipv4Regex = /^(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])(\.(25[0-5]|2[0-4][0-9]|1[0-9]{2}|[1-9]?[0-9])){3}$/;
export const ipv6Regex =
    /^(?:[0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}$|^::(?:[0-9a-fA-F]{1,4}:){0,6}[0-9a-fA-F]{1,4}$|^(?:[0-9a-fA-F]{1,4}:){1,7}:$|^(?:[0-9a-fA-F]{1,4}:){0,6}::(?:[0-9a-fA-F]{1,4}:){0,5}[0-9a-fA-F]{1,4}$/;

export function isValidHostname(hostname) {
    return hostnameRegex.test(hostname);
}

export function isValidHexadecimal(value) {
    return /^[0-9a-fA-F]+$/.test(value);
}

export function assertIntegerInRange(t, value, max, file, key, field, idx) {
    t.true(
        Number.isInteger(value) && value >= 0 && value <= max,
        `${file}: Invalid ${field} for ${key} at index ${idx}`
    );
}

export function validateURL(
    t,
    value,
    subdomain,
    messagePrefix,
    messageSuffix = "",
    invalidMessage = `${messagePrefix}Invalid URL`,
    selfMessage = messagePrefix
) {
    t.true(
        value.startsWith("http://") || value.startsWith("https://"),
        `${messagePrefix} must start with http:// or https://${messageSuffix}`
    );
    t.notThrows(() => new URL(value), `${invalidMessage}${messageSuffix}`);

    const urlHost = new URL(value).host;
    t.false(urlHost === `${subdomain}.is-a.dev`, `${selfMessage} cannot point to itself${messageSuffix}`);
}
