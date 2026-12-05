import Head from "next/head";
import "../styles/original.css";
import "../styles/app.css";
export default function App({ Component, pageProps, router }) {
  const name = router.pathname.slice(1);
  return (
    <>
      <Head>
        <title>
          {name
            ? name.charAt(0).toUpperCase() + name.slice(1) + " — Project Beta"
            : "Project Beta — Learn from the pros"}
        </title>
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover"
        />
        <meta name="theme-color" content="#0a0f1e" />
        <link rel="icon" href="/favicon.svg" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap"
        />
        {name && <meta name="robots" content="noindex" />}
      </Head>
      <Component key={router.pathname} {...pageProps} />
    </>
  );
}
