import t from "ava";
import fs from "fs-extra";
import path from "path";

import trustedUsers from "../util/trusted.json" with { type: "json" };

const requiredEnvVars = ["PR_AUTHOR", "PR_AUTHOR_ID"];
const requiredPullRequestEnvVars = [...requiredEnvVars, "CHANGED_FILES", "DELETED_FILES"];

const trusted = trustedUsers.map((u) => u.id.toString());
const admins = trustedUsers.filter((u) => u.admin).map((u) => u.id.toString());

function getDomainData(subdomain) {
    try {
        const data = fs.readJsonSync(path.join(path.resolve("domains"), `${subdomain}.json`));
        return data;
    } catch (error) {
        throw new Error(`Failed to read JSON for ${subdomain}: ${error.message}`, { cause: error });
    }
}

function parseJSONEnv(t, variable) {
    if (!process.env[variable]) {
        t.fail(`Missing required environment variable: ${variable}`);
        return null;
    }

    try {
        const value = JSON.parse(process.env[variable]);
        if (!Array.isArray(value)) {
            t.fail(`${variable} must contain a JSON array`);
            return null;
        }
        return value;
    } catch (error) {
        t.fail(`Invalid JSON in ${variable}: ${error.message}`);
        return null;
    }
}

t("Users can only update their own subdomains", (t) => {
    const hasPRVariables = requiredPullRequestEnvVars.some((variable) => process.env[variable]);
    if (process.env.GITHUB_EVENT_NAME !== "pull_request" && !hasPRVariables) return t.pass();

    const missingEnvVars = requiredPullRequestEnvVars.filter((variable) => !process.env[variable]);
    if (missingEnvVars.length) {
        t.fail(`Missing required PR environment variable(s): ${missingEnvVars.join(", ")}`);
        return;
    }

    const changedFiles = parseJSONEnv(t, "CHANGED_FILES");
    const deletedFiles = parseJSONEnv(t, "DELETED_FILES");
    if (!changedFiles || !deletedFiles) return;

    const prAuthor = process.env.PR_AUTHOR.toLowerCase();
    const prAuthorId = process.env.PR_AUTHOR_ID;

    const changedJSONFiles = changedFiles
        .filter((file) => typeof file === "string" && file.startsWith("domains/"))
        .map((file) => path.basename(file));
    const deletedJSONFiles = deletedFiles
        .filter((file) => file && typeof file.name === "string" && file.name.startsWith("domains/"))
        .map((file) => path.basename(file.name));

    if (!changedJSONFiles.length && !deletedJSONFiles.length) return t.pass();
    if (process.env.PR_LABELS && process.env.PR_LABELS.includes("ci: bypass-owner-check")) return t.pass();

    changedJSONFiles.forEach((file) => {
        const subdomain = file.replace(/\.json$/, "");
        const data = getDomainData(subdomain);

        if (data.owner.username === "is-a-dev") {
            t.true(
                admins.includes(prAuthorId),
                `${subdomain}: ${prAuthor} is not authorized to update ${subdomain}.is-a.dev`
            );
        } else {
            t.true(
                data.owner.username.toLowerCase() === prAuthor || trusted.includes(prAuthorId),
                `${file}: ${prAuthor} is not authorized to update ${subdomain}.is-a.dev`
            );
        }
    });

    deletedJSONFiles.forEach((file) => {
        const subdomain = file.replace(/\.json$/, "");
        const deletedFile = deletedFiles.find((f) => f.name === `domains/${file}`);
        if (!deletedFile || typeof deletedFile.data !== "string") {
            t.fail(`${file}: Deleted file patch data is unavailable`);
            return;
        }

        const reconstructedJSON = deletedFile.data
            .split("\n")
            .filter((line) => line.startsWith("-") && !line.startsWith("---"))
            .map((line) => line.substring(1))
            .join("\n");
        let data;
        try {
            data = JSON.parse(reconstructedJSON);
        } catch (error) {
            t.fail(`${file}: Failed to reconstruct deleted JSON: ${error.message}`);
            return;
        }

        if (!data || typeof data !== "object" || !data.owner || typeof data.owner !== "object") {
            t.fail(`${file}: Reconstructed deleted JSON has no owner object`);
            return;
        }

        if (data.owner.username === "is-a-dev") {
            t.true(
                admins.includes(prAuthorId),
                `${subdomain}: ${prAuthor} is not authorized to delete ${subdomain}.is-a.dev`
            );
        } else {
            t.true(
                data.owner.username.toLowerCase() === prAuthor || trusted.includes(prAuthorId),
                `${file}: ${prAuthor} is not authorized to delete ${subdomain}.is-a.dev`
            );
        }
    });

    t.pass();
});
