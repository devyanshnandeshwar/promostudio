import {handleEpisodeUpload} from "../../src/lib/upload";
const [settingsPath,sourcePath]=process.argv.slice(2);if(!settingsPath||!sourcePath)throw new Error("Synthetic worker arguments missing");
const settings=await Bun.file(settingsPath).json();const form=new FormData();form.append("file",new File([await Bun.file(sourcePath).text()],"episode.txt"));
const response=await handleEpisodeUpload(new Request("http://localhost:3000/api/analyze",{method:"POST",body:form}),settings);console.log(response.status);await response.text();
