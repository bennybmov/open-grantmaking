// Runs before dev, build and start. The utilities the app calls (schedules, documents, Findings) run TypeScript directly,
// which needs Node 24. On an older Node they fail later with an unclear "Unknown file extension .ts", so stop here instead.
const major = Number(process.versions.node.split(".")[0]);
if (major < 24) {
  console.error(`\nOpen Grantmaking needs Node 24 or newer. This is Node ${process.version}.`);
  console.error("Install Node 24 (see .nvmrc at the top of the repository): with nvm, run 'nvm install 24 && nvm use 24'; with fnm, 'fnm use 24'.\n");
  process.exit(1);
}
