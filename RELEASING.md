# Checks and releases

Ordinary pull requests and pushes to main start no general CI build or test jobs.
Quality runs locally against an isolated copy of the exact Git index, including
partially staged files and staged workspace packages. The hook preserves the
working tree and index. Install dependencies again after pulling this change to
wire the hook in each clone; automation and GitHub edits do not execute local hooks.

```sh
git config core.hooksPath .githooks
bash scripts/check-local.sh
```


Use Conventional Commit PR titles and squash merges. Keep feature/fix/breaking
changes meaningful: Convco uses them to choose the next version and groups notes
like simonpokorny/skills. Other commit types are hidden from the changelog.
A breaking change uses the Conventional Commit breaking marker.

## Release a version

1. On main, run Actions → Prepare release → Run workflow. Choose auto, patch,
   minor or major. This is manual release preparation, with no scheduled polling.
2. Review the release/next PR containing CHANGELOG.md, version updates and
   .github/release-source.json. Squash merge with its chore(release): vX.Y.Z title.
   If main changes after preparation, run Prepare release again to refresh the PR;
   the tagger rejects a stale source commit.
3. The merge creates only the stable vX.Y.Z tag at that commit. The tag starts the
   production release workflow. The GitHub Release is published after successful
   archive verification, with the current changelog section as notes.
   Manually pushed stable tags on main remain supported; without a matching
   changelog section the publisher uses GitHub generated notes.

The tag creator reconciles retries without moving an existing tag. Stable tags
exclude prereleases and leading zeroes, and release workflows verify that the
commit belongs to main before loading deployment credentials. Repositories with manual production rehearsals restrict them to main and do not publish or deploy.
Do not reuse or move a published version tag.

## Repository setup and rollout

- Configure RELEASE_TOKEN as an organization secret scoped to these repositories,
  or a repository secret. Use a GitHub App token or a fine-grained personal token
  with Contents and Pull requests read/write. The token must be allowed to create
  release/next PRs and stable version tags. GITHUB_TOKEN cannot replace it for
  tagging: tags it creates do not trigger the downstream image workflow.
- Allow stable version tags in the production environments' deployment branch/tag
  policies, alongside main for manual rehearsals. A main-only environment policy
  would block the tag jobs.
- Retain the existing production environment approvals, scoped publisher credentials
  and digest deployment activation flags. A source change does not switch a live
  Dokploy application. Before enabling tag deployments, disable main push
  auto-deploy in Dokploy and complete the existing verified-image source cutover.
  Confirm the existing deployment source and environment before changing it.
- If branch rules require checks removed by this policy, remove those required
  status contexts during rollout. Optional manual workflows will not report them
  for every PR. Repository settings are separate from these source changes.
- Keep Convco's version and SHA256 together in .github/actions/setup-convco/action.yml.
  Updates must verify the new release asset checksum.


