var domainName = "is-a.dev";
var registrar = NewRegistrar("none");
var dnsProvider = DnsProvider(NewDnsProvider("cloudflare"));

function getDomainsList(filesPath) {
    var result = [];
    var files = glob.apply(null, [filesPath, true, ".json"]);

    for (var i = 0; i < files.length; i++) {
        var name = files[i]
            .split("/")
            .pop()
            .replace(/\.json$/, "");

        result.push({ name: name, data: require(files[i]) });
    }

    return result;
}

function fqdn(value) {
    return value + ".";
}

function quoteTXT(value) {
    return value.length <= 255 ? "\"" + value + "\"" : value;
}

function proxyA(name) {
    return A(name, IP("192.0.2.1"), CF_PROXY_ON);
}

var domains = getDomainsList("./domains");
var records = [];

for (var subdomain in domains) {
    var subdomainName = domains[subdomain].name;
    var data = domains[subdomain].data;
    var proxyState = data.proxied ? CF_PROXY_ON : CF_PROXY_OFF;
    var iterateRecords = function(recordType, callback) {
        if (data.records[recordType]) {
            if (Array.isArray(data.records[recordType])) {
                for (var key in data.records[recordType]) {
                    callback(key, data.records[recordType][key]);
                }
            } else {
                callback(null, data.records[recordType]);
            }
        }
    };

    // Handle A records
    iterateRecords("A", function(a, value) {
        records.push(A(subdomainName, IP(value), proxyState));
    });

    // Handle AAAA records
    iterateRecords("AAAA", function(aaaa, value) {
        records.push(AAAA(subdomainName, value, proxyState));
    });

    // Handle CAA records
    iterateRecords("CAA", function(caa, caaRecord) {
        records.push(CAA(subdomainName, caaRecord.tag, caaRecord.value));
    });

    // Handle CNAME records
    if (data.records.CNAME) {
        records.push(ALIAS(subdomainName, fqdn(data.records.CNAME), proxyState));
    }

    // Handle DS records
    iterateRecords("DS", function(ds, dsRecord) {
        records.push(DS(subdomainName, dsRecord.key_tag, dsRecord.algorithm, dsRecord.digest_type, dsRecord.digest));
    });

    // Handle MX records
    iterateRecords("MX", function(mx, mxRecord) {
        if (typeof mxRecord === "string") {
            records.push(MX(subdomainName, 10 + parseInt(mx), fqdn(mxRecord)));
        } else {
            records.push(MX(subdomainName, parseInt(mxRecord.priority), fqdn(mxRecord.target)));
        }
    });

    // Handle NS records
    iterateRecords("NS", function(ns, value) {
        records.push(NS(subdomainName, fqdn(value)));
    });

    // Handle SRV records
    iterateRecords("SRV", function(srv, srvRecord) {
        records.push(SRV(subdomainName, srvRecord.priority, srvRecord.weight, srvRecord.port, fqdn(srvRecord.target)));
    });

    // Handle TLSA records
    iterateRecords("TLSA", function(tlsa, tlsaRecord) {
        records.push(
            TLSA(
                subdomainName,
                tlsaRecord.usage,
                tlsaRecord.selector,
                tlsaRecord.matching_type,
                tlsaRecord.certificate
            )
        );
    });

    // Handle TXT records
    iterateRecords("TXT", function(txt, value) {
        records.push(TXT(subdomainName, quoteTXT(value)));
    });

    // Handle URL records
    if (data.records.URL) {
        records.push(proxyA(subdomainName));
    }
}

var reserved = require("./util/reserved.json");

// Handle reserved domains
for (var i = 0; i < reserved.length; i++) {
    var subdomainName = reserved[i];
    records.push(proxyA(subdomainName));
}

// Zone last updated TXT record
records.push(TXT("_zone-updated", "\"" + Date.now().toString() + "\""));

var ignored = [
    IGNORE("\\*", "A"),
    IGNORE("*._domainkey", "TXT"),
    IGNORE("@", "*"),
    IGNORE("_acme-challenge", "TXT"),
    IGNORE("_discord", "TXT"),
    IGNORE("_dmarc", "TXT"),
    IGNORE("_gh-is-a-dev-o", "TXT"),
    IGNORE("_gh-is-a-dev-o.**", "TXT"),
    IGNORE("_github-pages-challenge-is-a-dev", "TXT"),
    IGNORE("_github-pages-challenge-is-a-dev.**", "TXT"),
    IGNORE("_psl", "TXT")
];

var internal = require("./util/internal.json");

internal.forEach(function(subdomain) {
    ignored.push(IGNORE(subdomain, "*"));
});

D(domainName, registrar, dnsProvider, records, ignored);
