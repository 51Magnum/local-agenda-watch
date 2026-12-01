export function requirePublicHtml(html:string){
 if(/cf-chl-|Just a moment|Enable JavaScript and cookies to continue/i.test(html))throw Error("Official source access blocked by a challenge; cached records retained");
 return html;
}
