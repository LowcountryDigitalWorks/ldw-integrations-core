# Local test only. No sockets; deny network at runtime configuration.
using Workerd = import "/workerd/workerd.capnp";
const qualification :Workerd.Config = (
 services = [
  (name = "main", worker = (
   modules = [
    (name = "runtime-fixture/standalone-first.mjs", esModule = embed "runtime-fixture/standalone-first.mjs"),
    (name = "runtime-fixture/standalone-json.mjs", esModule = embed "runtime-fixture/standalone-json.mjs"),
    (name = "runtime-fixture/worker.mjs", esModule = embed "runtime-fixture/worker.mjs"),
    (name = "runtime-fixture/manifest-fixture.mjs", esModule = embed "runtime-fixture/manifest-fixture.mjs"),
    (name = "candidate/gateway.mjs", esModule = embed "candidate/gateway.mjs"),
    (name = "candidate/do-journal.mjs", esModule = embed "candidate/do-journal.mjs")
   ],
   compatibilityDate = "2026-12-02",
   compatibilityFlags = ["fetch_redirect_error"],
   durableObjectNamespaces = [(className = "AuditObject", uniqueKey = "ldw-synthetic-qualification-only-v013", enableSql = true)],
   durableObjectStorage = (localDisk = "auditDisk"),
   bindings = [(name = "AUDIT", durableObjectNamespace = "AuditObject")]
  )),
  (name = "auditDisk", disk = (path = "/state", writable = true)),
  (name = "internet", network = (allow = []))
 ]
);
