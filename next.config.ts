import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  webpack: (config) => {
    config.resolve.alias = {
      ...(config.resolve.alias ?? {}),
    };
    return config;
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {
            key: 'Content-Security-Policy',
            value: "frame-ancestors 'self' https://seamless-aml.com https://www.seamless-aml.com https://*.wixsite.com https://*.wix.com https://*.editorx.com;"
          }
        ]
      }
    ];
  },
};

export default nextConfig;
