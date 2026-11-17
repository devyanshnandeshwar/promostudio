import type {NextConfig} from "next";

const config:NextConfig={
  output:"standalone",
  outputFileTracingExcludes:{"/*":["./runs/**/*","./private/**/*","./output/**/*","./.env*","./I Married a Broken Soldier. He was a Duke/**/*","./Kuku - AI Generalist Assignment.pdf"]},
};
export default config;
