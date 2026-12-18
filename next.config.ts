import type { NextConfig } from "next";
import { withEve } from "eve/next";

const nextConfig: NextConfig = {};

// Mounts the agent/ eve app at /eve/v1/* on this same origin: `next dev`
// boots the eve dev server beside it and rewrites the routes; on Vercel the
// agent deploys as one project (see node_modules/eve/docs/guides/frontend/nextjs.mdx).
export default withEve(nextConfig);
