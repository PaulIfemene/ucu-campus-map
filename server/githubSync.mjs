/**
 * Publishes live map JSON data and uploaded media directly to a GitHub repository
 * in a single atomic commit using the GitHub Git Data API.
 *
 * Requires environment variables:
 *   GITHUB_TOKEN  - Fine-grained PAT with Contents: Read & Write permission
 *   GITHUB_REPO   - "owner/repo-name"
 *   GITHUB_BRANCH - optional (defaults to "main")
 */

export function getGithubSyncConfig() {
  const token = (process.env.GITHUB_TOKEN || "").trim();
  const repo = (process.env.GITHUB_REPO || "").trim();
  const branch = (process.env.GITHUB_BRANCH || "main").trim();
  return {
    configured: Boolean(token && repo && repo.includes("/")),
    token,
    repo,
    branch,
  };
}

async function ghRequest(token, url, init = {}) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`GitHub API ${res.status}: ${text.slice(0, 240)}`);
  }
  return res.json();
}

/**
 * Commits campus.json, tags.json, settings.json, manifest.json, and optional uploaded binary
 * images directly to GitHub so Netlify builds & Git history stay 100% in sync.
 */
export async function publishSnapshotToGithub({
  campus,
  tags,
  settings,
  updatedAt,
  extraUploads = [], // Array<{ filename: string, base64: string }>
  commitMessage,
}) {
  const cfg = getGithubSyncConfig();
  if (!cfg.configured) {
    throw new Error(
      "GitHub sync is not configured. Set GITHUB_TOKEN and GITHUB_REPO (owner/repo) in Netlify environment variables."
    );
  }

  const apiBase = `https://api.github.com/repos/${cfg.repo}`;
  const refData = await ghRequest(
    cfg.token,
    `${apiBase}/git/ref/heads/${encodeURIComponent(cfg.branch)}`
  );
  const headCommitSha = refData.object.sha;

  const headCommit = await ghRequest(cfg.token, `${apiBase}/git/commits/${headCommitSha}`);
  const baseTreeSha = headCommit.tree.sha;

  const manifest = {
    updatedAt: updatedAt || new Date().toISOString(),
    source: "live-admin-publish",
    buildingsCount: Array.isArray(campus?.buildings) ? campus.buildings.length : 0,
    tagsCount: Array.isArray(tags) ? tags.length : 0,
  };

  const filesToCommit = [
    {
      path: "public/data/campus.json",
      content: JSON.stringify(campus, null, 2),
      encoding: "utf-8",
    },
    {
      path: "public/data/tags.json",
      content: JSON.stringify(tags, null, 2),
      encoding: "utf-8",
    },
    {
      path: "public/data/settings.json",
      content: JSON.stringify(settings, null, 2),
      encoding: "utf-8",
    },
    {
      path: "public/data/manifest.json",
      content: JSON.stringify(manifest, null, 2),
      encoding: "utf-8",
    },
  ];

  for (const upload of extraUploads) {
    if (!upload?.filename || !upload?.base64) continue;
    filesToCommit.push({
      path: `public/uploads/${upload.filename}`,
      content: upload.base64,
      encoding: "base64",
    });
  }

  const treeItems = [];
  for (const file of filesToCommit) {
    const blob = await ghRequest(cfg.token, `${apiBase}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: file.content, encoding: file.encoding }),
    });
    treeItems.push({
      path: file.path,
      mode: "100644",
      type: "blob",
      sha: blob.sha,
    });
  }

  const newTree = await ghRequest(cfg.token, `${apiBase}/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      base_tree: baseTreeSha,
      tree: treeItems,
    }),
  });

  const message =
    commitMessage ||
    `chore(map): publish ${manifest.tagsCount} mapped places & campus edits (${manifest.updatedAt.slice(0, 16)}Z)`;

  const newCommit = await ghRequest(cfg.token, `${apiBase}/git/commits`, {
    method: "POST",
    body: JSON.stringify({
      message,
      tree: newTree.sha,
      parents: [headCommitSha],
    }),
  });

  await ghRequest(cfg.token, `${apiBase}/git/refs/heads/${encodeURIComponent(cfg.branch)}`, {
    method: "PATCH",
    body: JSON.stringify({ sha: newCommit.sha }),
  });

  return {
    ok: true,
    commitSha: newCommit.sha,
    branch: cfg.branch,
    repo: cfg.repo,
    filesCommitted: filesToCommit.length,
    updatedAt: manifest.updatedAt,
  };
}
