const extensionGlobals = {
  chrome: "readonly",
  crypto: "readonly",
  TextEncoder: "readonly",
  clearTimeout: "readonly",
  globalThis: "readonly",
  setTimeout: "readonly",
  URL: "readonly",
};

export default [
  {
    ignores: ["dist/**", "node_modules/**", "coverage/**", "store-assets/**"],
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "script",
    },
    rules: {
      eqeqeq: ["error", "always", { null: "ignore" }],
      "no-shadow": "error",
      "no-throw-literal": "error",
      "no-undef": "error",
      "no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "no-var": "error",
      "prefer-const": "error",
    },
  },
  // Extension code runs in Chrome: no Node globals there.
  {
    files: ["shared.js"],
    languageOptions: { globals: extensionGlobals },
  },
  {
    files: ["background.js"],
    languageOptions: { globals: { ...extensionGlobals, importScripts: "readonly", ProxyShared: "readonly" } },
  },
  {
    files: ["popup.js"],
    languageOptions: {
      globals: {
        ...extensionGlobals,
        document: "readonly",
        navigator: "readonly",
        Option: "readonly",
        ProxyShared: "readonly",
      },
    },
  },
  {
    files: ["tests/**/*.js"],
    languageOptions: {
      globals: {
        __dirname: "readonly",
        clearTimeout: "readonly",
        module: "readonly",
        require: "readonly",
        setImmediate: "readonly",
        setTimeout: "readonly",
        URL: "readonly",
      },
    },
  },
];
