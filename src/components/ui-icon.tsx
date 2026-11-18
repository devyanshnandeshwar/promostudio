import type {ReactNode} from "react";

type IconName="play"|"pause"|"arrow-right"|"arrow-up"|"download"|"file"|"search"|"check"|"emotion"|"rank"|"review"|"retry";
const shapes:Record<IconName,ReactNode>={
  play:<path d="m8 5 11 7-11 7Z"/>,
  pause:<><path d="M8 5v14M16 5v14"/></>,
  "arrow-right":<><path d="M4 12h16M14 6l6 6-6 6"/></>,
  "arrow-up":<><path d="M12 20V4M6 10l6-6 6 6"/></>,
  download:<><path d="M12 3v12M7 10l5 5 5-5M4 16v5h16v-5"/></>,
  file:<><path d="M14 3H5v18h14V8ZM14 3v5h5M8 12h8M8 16h6"/></>,
  search:<><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></>,
  check:<><path d="m4 12 5 5L20 6"/></>,
  emotion:<><path d="M3 12h4l3-7 4 14 3-7h4"/></>,
  rank:<><path d="M4 20h16M7 16v-5M12 16V4M17 16V8"/></>,
  retry:<><path d="M20 12a8 8 0 1 1-2.5-5.8M20 4v5h-5"/></>,
  review:<><circle cx="10" cy="7" r="3"/><path d="M3 21v-3a7 7 0 0 1 11-5M16 18l2 2 4-5"/></>,
};
export function UiIcon({name}:{name:IconName}){
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}
