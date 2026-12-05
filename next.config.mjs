const exporting = process.env.SITE_EXPORT === "1";
export default {
  ...(exporting
    ? { output: "export" }
    : {
        async headers() {
          return [
            {
              source: "/:path*",
              headers: [
                { key: "X-Content-Type-Options", value: "nosniff" },
                {
                  key: "Referrer-Policy",
                  value: "strict-origin-when-cross-origin",
                },
                { key: "X-Frame-Options", value: "SAMEORIGIN" },
                {
                  key: "Permissions-Policy",
                  value: "camera=(), microphone=(), geolocation=()",
                },
                {
                  key: "Content-Security-Policy",
                  value:
                    "object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'",
                },
              ],
            },
          ];
        },
        async redirects() {
          return [
            { source: "/index.html", destination: "/", permanent: true },
            {
              source:
                "/:page(login|signup|forgot|reset|dashboard|courses|course|tests|cohort|profile).html",
              destination: "/:page",
              permanent: true,
            },
          ];
        },
      }),
  poweredByHeader: false,
  reactStrictMode: true,
  env: { NEXT_PUBLIC_STATIC_HOST: exporting ? "1" : "0" },
};
