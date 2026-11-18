// Close containers only: never supply a missing value, quote, comma or field.
export function parseProviderJson(text:string):{value:unknown;text:string;appended:string}{
  try{return {value:JSON.parse(text),text,appended:""};}
  catch(original){
    const closers:string[]=[];let quoted=false;let escaped=false;
    for(const character of text){
      if(quoted){
        if(escaped)escaped=false;
        else if(character==="\\")escaped=true;
        else if(character==='"')quoted=false;
      }else if(character==='"')quoted=true;
      else if(character==="{")closers.push("}");
      else if(character==="[")closers.push("]");
      else if(character==="}"||character==="]"){if(closers.pop()!==character)throw original;}
    }
    const last=text.trimEnd().at(-1);
    if(quoted||!closers.length||last==="["||last==="{"||last===":"||last===",")throw original;
    const appended=closers.reverse().join("");const closed=text+appended;
    return {value:JSON.parse(closed),text:closed,appended};
  }
}
