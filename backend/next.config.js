/** @type {import('next').NextConfig} */
const allowedOrigin =
  process.env.FRONTEND_ORIGIN || 'http://localhost:5173'

const nextConfig = {
  /**
   * This project uses Next.js 14.2.5.
   *
   * Keep Transformers.js and ONNX Runtime as normal Node.js dependencies
   * instead of asking Webpack to parse and bundle their native `.node` files.
   */
  experimental: {
    serverComponentsExternalPackages: [
      '@xenova/transformers',
      'onnxruntime-node',
    ],
  },

  webpack(config, { isServer }) {
    if (!isServer) {
      config.resolve.alias = {
        ...config.resolve.alias,

        // Native ONNX Runtime must never enter a browser bundle.
        'onnxruntime-node': false,
      }
    }

    return config
  },

  async headers() {
    return [
      {
        source: '/api/:path*',
        headers: [
          {
            key: 'Access-Control-Allow-Origin',
            value: allowedOrigin,
          },
          {
            key: 'Access-Control-Allow-Credentials',
            value: 'true',
          },
          {
            key: 'Access-Control-Allow-Methods',
            value: 'GET,POST,PATCH,DELETE,OPTIONS',
          },
          {
            key: 'Access-Control-Allow-Headers',
            value: 'Content-Type, Authorization',
          },
        ],
      },
    ]
  },
}

module.exports = nextConfig
