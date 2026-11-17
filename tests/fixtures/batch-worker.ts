import {writeSync} from "node:fs";
import {runShow} from "../../src/lib/show-run";
import {ModelConfigSchema} from "../../src/lib/model";

const [inputDirectory, outputDirectory, configPath] = process.argv.slice(2);
if (!inputDirectory || !outputDirectory || !configPath) throw new Error("Missing synthetic worker arguments");
const config = ModelConfigSchema.parse(await Bun.file(configPath).json());
await runShow({inputDirectory, outputDirectory, config, onProgress(event) {
  if (event.event === "finished") { writeSync(1, "checkpoint\n"); process.kill(process.pid, "SIGSTOP"); }
}});
