// Conventional Commits（feat: / fix: / docs: / refactor: / test: / chore: …）。件名は日本語でよい。
export default {
  extends: ["@commitlint/config-conventional"],
  rules: {
    "subject-case": [0],
  },
};
