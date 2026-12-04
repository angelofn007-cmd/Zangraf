import type {NextConfig} from 'next';

/** Arquivos de public/ que não mudam de conteúdo sem mudar de nome. Ao trocar um deles, use um nome novo. */
const IMMUTABLE_FOLDERS = ['fonts', 'vendor', 'sounds', 'textures'];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // AVIF quando o navegador aceita (fotos menores que em WebP); WebP para os demais.
  images: {formats: ['image/avif', 'image/webp']},
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'X-Content-Type-Options', value: 'nosniff'},
          {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
          {key: 'X-Frame-Options', value: 'SAMEORIGIN'},
          {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()'},
        ],
      },
      ...IMMUTABLE_FOLDERS.map(folder => ({
        source: `/${folder}/:path*`,
        headers: [{key: 'Cache-Control', value: 'public, max-age=31536000, immutable'}],
      })),
    ];
  },
};

export default nextConfig;
