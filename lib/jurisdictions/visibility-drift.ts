export function visibilityDrift(registry:{enabled:boolean;launchStatus:string},databaseStatus:string|undefined){
 const intended=registry.enabled&&registry.launchStatus==="public",published=databaseStatus==="public";
 return intended===published?undefined:"Registry visibility "+(intended?"public":"private")+" disagrees with DB publish state "+(databaseStatus??"missing");
}
