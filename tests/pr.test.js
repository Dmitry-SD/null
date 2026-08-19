import t from "ava";
import path from "path";

import trustedUsers from "../util/trusted.json" with { type: "json" };
import { getDomainData, subdomainOf } from "./helpers.js";

const requiredEnvVars = ["PR_AUTHOR", "PR_AUTHOR_ID"];

const trusted = trustedUsers.map((u) => u.id.toString());
const admins = trustedUsers.filter((u) => u.admin).map((u) => u.id.toString());

function validateOwnerAuthorization(t, data, file, subdomain, prAuthor, prAuthorId, action) {
    if (data.owner.username === "is-a-dev") {
        t.true(
            admins.includes(prAuthorId),
            `${subdomain}: ${prAuthor} is not authorized to ${action} ${subdomain}.is-a.dev`
        );
    } else {
        t.true(
            data.owner.username.toLowerCase() === prAuthor || trusted.includes(prAuthorId),
            `${file}: ${prAuthor} is not authorized to ${action} ${subdomain}.is-a.dev`
        );
    }
}

t("Users can only update their own subdomains", (t) => {
    if (requiredEnvVars.every((v) => process.env[v])) {
        const changedFiles = JSON.parse(process.env.CHANGED_FILES);
        const deletedFiles = JSON.parse(process.env.DELETED_FILES);
        const prAuthor = process.env.PR_AUTHOR.toLowerCase();
        const prAuthorId = process.env.PR_AUTHOR_ID;

        const changedJSONFiles = changedFiles
            .filter((file) => file.startsWith("domains/"))
            .map((file) => path.basename(file));
        const deletedJSONFiles = deletedFiles
            .filter((file) => file.name.startsWith("domains/"))
            .map((file) => path.basename(file.name));

        if (!changedJSONFiles && !deletedFiles) return t.pass();
        if (process.env.PR_LABELS && process.env.PR_LABELS.includes("ci: bypass-owner-check")) return t.pass();

        changedJSONFiles.forEach((file) => {
            const subdomain = subdomainOf(file);
            const data = getDomainData(subdomain);

            validateOwnerAuthorization(t, data, file, subdomain, prAuthor, prAuthorId, "update");
        });

        deletedJSONFiles.forEach((file) => {
            const subdomain = subdomainOf(file);
            const data = JSON.parse(
                deletedFiles
                    .find((f) => f.name === `domains/${file}`)
                    .data.split("\n")
                    .filter((line) => line.startsWith("-") && !line.startsWith("---"))
                    .map((line) => line.substring(1))
                    .join("\n")
            );

            validateOwnerAuthorization(t, data, file, subdomain, prAuthor, prAuthorId, "delete");
        });
    }

    t.pass();
});
