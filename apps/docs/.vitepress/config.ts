import { defineConfig } from "vitepress";

export default defineConfig({
  title: "fouine",
  description: "Self-hosted AI code reviewer for GitHub",
  base: "/fouine/",
  cleanUrls: true,
  head: [["link", { rel: "icon", type: "image/png", href: "/logo.png" }]],

  themeConfig: {
    logo: "/logo.png",

    nav: [
      { text: "Guide", link: "/guide/" },
      { text: "Architecture", link: "/architecture/" },
      { text: "API", link: "/api/" },
      {
        text: "Links",
        items: [
          { text: "GitHub", link: "https://github.com/Karnak19/fouine" },
          { text: "Contributing", link: "/contributing/" },
        ],
      },
    ],

    sidebar: {
      "/guide/": [
        {
          text: "Introduction",
          items: [
            { text: "What is fouine?", link: "/guide/" },
            { text: "Quick Start", link: "/guide/quickstart" },
          ],
        },
        {
          text: "Setup",
          items: [
            { text: "GitHub App", link: "/guide/github-app" },
            { text: "Installation", link: "/guide/installation" },
            { text: "Configuration", link: "/guide/configuration" },
          ],
        },
        {
          text: "Features",
          items: [
            { text: "Dashboard", link: "/guide/dashboard" },
            { text: "Merger", link: "/guide/merger" },
            { text: "Chat and /build", link: "/guide/chat" },
            { text: "MCP server", link: "/guide/mcp" },
            { text: "Slack and Discord", link: "/guide/channels" },
          ],
        },
      ],
      "/architecture/": [
        {
          text: "Architecture",
          items: [{ text: "Overview", link: "/architecture/" }],
        },
      ],
      "/api/": [
        {
          text: "API Reference",
          items: [{ text: "REST API", link: "/api/" }],
        },
      ],
      "/contributing/": [
        {
          text: "Contributing",
          items: [{ text: "Development Guide", link: "/contributing/" }],
        },
      ],
    },

    socialLinks: [{ icon: "github", link: "https://github.com/Karnak19/fouine" }],

    search: {
      provider: "local",
    },

    editLink: {
      pattern: "https://github.com/Karnak19/fouine/edit/main/apps/docs/:path",
    },

    footer: {
      message: "Released under the MIT License.",
    },
  },
});
