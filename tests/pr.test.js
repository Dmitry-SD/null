import t from "ava";
import fs from "fs-extra";
import path from "path";

import trustedUsers from "../util/trusted.json" with { type: "json" };

const requiredEnvVars = ["PR_AUTHOR", "PR_AUTHOR_ID", "CHANGED_FILES", "DELETED_FILES"];

const trusted = trustedUsers.map((u) => u.id.toString());
const admins = trustedUsers.filter((u) => u.admin).map((u) => u.id.toString());

const domainsPath = path.resolve("domains");
const baseDomainsPath = path.resolve("base-domains");

function getDomainData(subdomain) {
    try {
        const data = fs.readJsonSync(path.join(domainsPath, `${subdomain}.json`));
        return data;
    } catch (error) {
        throw new Error(`Failed to read JSON for ${subdomain}: ${error.message}`);
    }
}

// Content of a domain file as it exists on the base branch, or null if it is a new file.
// The base branch version is the source of truth for ownership: a pull request cannot
// grant itself permission over an existing subdomain by rewriting the owner field.
function getBaseDomainData(file) {
    const filePath = path.join(baseDomainsPath, file);
    if (!fs.existsSync(filePath)) return null;

    try {
        return fs.readJsonSync(filePath);
    } catch (error) {
        throw new Error(`Failed to read base branch JSON for ${file}: ${error.message}`);
    }
}

function assertAuthorized(t, data, subdomain, action, prAuthor, prAuthorId) {
    if (data.owner.username.toLowerCase() === "is-a-dev") {
        t.true(
            admins.includes(prAuthorId),
            `${subdomain}: ${prAuthor} is not authorized to ${action} ${subdomain}.is-a.dev`
        );
    } else {
        t.true(
            data.owner.username.toLowerCase() === prAuthor || trusted.includes(prAuthorId),
            `${subdomain}: ${prAuthor} is not authorized to ${action} ${subdomain}.is-a.dev`
        );
    }
}

t("Users can only update their own subdomains", (t) => {
    const missingEnvVars = requiredEnvVars.filter((v) => !process.env[v]);

    if (missingEnvVars.length) {
        // Never skip the check silently while running against a pull request
        t.false(
            process.env.GITHUB_EVENT_NAME === "pull_request",
            `Cannot verify subdomain ownership, missing environment variables: ${missingEnvVars.join(", ")}`
        );

        return t.pass();
    }

    const changedFiles = JSON.parse(process.env.CHANGED_FILES);
    const deletedFiles = JSON.parse(process.env.DELETED_FILES);
    const prAuthor = process.env.PR_AUTHOR.toLowerCase();
    const prAuthorId = process.env.PR_AUTHOR_ID;

    if (process.env.PR_LABELS && JSON.parse(process.env.PR_LABELS).includes("ci: bypass-owner-check")) {
        return t.pass();
    }

    const domainFilePattern = /^domains\/[^/]+\.json$/;
    const changedDomainPaths = changedFiles.filter((file) => file.startsWith("domains/"));

    changedDomainPaths.forEach((file) =>
        t.regex(file, domainFilePattern, `${file}: Domain files must be JSON files directly inside domains/`)
    );

    const changedJSONFiles = changedDomainPaths
        .filter((file) => domainFilePattern.test(file))
        .map((file) => path.basename(file));
    const deletedJSONFiles = deletedFiles
        .filter((file) => file.name.startsWith("domains/"))
        .map((file) => path.basename(file.name));

    if (!changedJSONFiles.length && !deletedJSONFiles.length) return t.pass();

    changedJSONFiles.forEach((file) => {
        const subdomain = file.replace(/\.json$/, "");
        const baseData = getBaseDomainData(file);

        // Existing subdomain: the author must own it on the base branch
        if (baseData) assertAuthorized(t, baseData, subdomain, "update", prAuthor, prAuthorId);

        // Proposed content: the author must also own the result of the change
        assertAuthorized(t, getDomainData(subdomain), subdomain, "update", prAuthor, prAuthorId);
    });

    deletedJSONFiles.forEach((file) => {
        const subdomain = file.replace(/\.json$/, "");
        const patch = deletedFiles.find((f) => f.name === `domains/${file}`).data;

        if (!patch) {
            t.fail(`${subdomain}: Cannot verify ownership of the deleted file, no patch data available`);
            return;
        }

        const data = JSON.parse(
            patch
                .split("\n")
                .filter((line) => line.startsWith("-") && !line.startsWith("---"))
                .map((line) => line.substring(1))
                .join("\n")
        );

        assertAuthorized(t, data, subdomain, "delete", prAuthor, prAuthorId);
    });

    t.pass();
});
