import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  serverExternalPackages: ["unpdf"],
  serverActions: {
    bodySizeLimit: "20mb",
  },
};

export default nextConfig;
