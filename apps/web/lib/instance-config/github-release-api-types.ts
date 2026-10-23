/** Array returned by the repository releases endpoint. */
export type GitHubReleasesResponse = GitHubRelease[];

/** GitHub account shared by release authors and asset uploaders. */
export interface GitHubReleaseUser {
    login: string;
    id: number;
    node_id: string;
    avatar_url: string;
    gravatar_id: string | null;
    url: string;
    html_url: string;
    followers_url: string;
    following_url: string;
    gists_url: string;
    starred_url: string;
    subscriptions_url: string;
    organizations_url: string;
    repos_url: string;
    events_url: string;
    received_events_url: string;
    type: string;
    user_view_type: string;
    site_admin: boolean;
}

/** Downloadable release asset. Timestamps remain ISO 8601 strings. */
export interface GitHubReleaseAsset {
    url: string;
    id: number;
    node_id: string;
    name: string;
    label: string | null;
    uploader: GitHubReleaseUser | null;
    content_type: string;
    state: string;
    size: number;
    digest: string | null;
    download_count: number;
    created_at: string;
    updated_at: string;
    browser_download_url: string;
}

/** Release response matching the supplied payload, with nullable metadata. */
export interface GitHubRelease {
    url: string;
    assets_url: string;
    upload_url: string;
    html_url: string;
    id: number;
    author: GitHubReleaseUser;
    node_id: string;
    tag_name: string;
    target_commitish: string;
    name: string | null;
    draft: boolean;
    immutable: boolean;
    prerelease: boolean;
    created_at: string;
    updated_at: string;
    published_at: string | null;
    assets: GitHubReleaseAsset[];
    tarball_url: string | null;
    zipball_url: string | null;
    body: string | null;
}
