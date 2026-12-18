import { build } from "esbuild";
import { createPluginBundlerPresets } from "@paperclipai/plugin-sdk/bundlers";

const { esbuild } = createPluginBundlerPresets({ uiEntry: "src/ui/index.tsx" });
await Promise.all(Object.values(esbuild).map(options => build(options)));
