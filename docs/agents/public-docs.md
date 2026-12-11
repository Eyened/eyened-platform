# Public documentation

Pages under `docs/src/` are published with the repository. Write them for a reader of that repository.

- State the behaviour and the steps that use files committed in the repo: example compose files, the module contract, the route.
- Do not mention gitignore, files that exist only on a machine, or where a checkout keeps local data.
- Do not mention accidents of one deployment: a directory Docker created as root, a log level set so a client stays quiet, an internal HTTP library, a host or path from a running site.
- Example names are generic. Use `Project_name` and `https://example.com`. Do not use a real project, study, patient, host, or dataset name.
- A paragraph that only makes sense if the reader knows an earlier design, a review comment, or a local debugging session does not belong. Say what the reader does and what they get.

```text
Bad:  compose.data-sources.yaml and extensions/ are gitignored. They stay on the machine.
Bad:  return ctx.project_name == "RS-I"
Good: return ctx.project_name == "Project_name"
```
