# Orbit event controls

This source inventory covers dashboard, capture, editor, calendar, workspace and Nova components. Repeated controls and data-driven fields share a source location. Component rows identify the call site. A handler listing alone does not demonstrate browser coverage.

## Verification map

| Flow | Coverage | Evidence |
|---|---|---|
| Dashboard and creation | PASS | [Browser scenarios](../e2e/events.mjs) for project links, reminders, tabs, history, search, sort, archive and restore |
| Capture | PASS | [Browser scenarios](../e2e/capture.mjs) for image OCR, PDF, paste, drafts, duplicates, profile and offline retry |
| Workspace | PASS | [Guest scenarios](../e2e/workspace.mjs) for assignments, uploads, restore, download, proof, offline mode, outcome and navigation |
| Signed-in data | NOT TESTED | Real account storage, transfer cancellation, multi-device writes and cloud AI require separate integration runs |
| Other individual actions | NOT TESTED | No blanket pass for every input, failure mode, browser permission or hardware combination |

## Controls by source location

| Location | Control | Accessible label, content or field source | Binding |
|---|---|---|---|
| [EventsPage.tsx:98](../src/pages/EventsPage.tsx#L98) | select |  &lt;option value=""&gt;Any&lt;/option&gt; {options.map((v) =&gt; ( &lt;option key={v} value={v}&gt; {key === 'project'  | onChange |
| [EventsPage.tsx:117](../src/pages/EventsPage.tsx#L117) | button | "List view" | onClick |
| [EventsPage.tsx:125](../src/pages/EventsPage.tsx#L125) | button | "Grid view" | onClick |
| [EventsPage.tsx:133](../src/pages/EventsPage.tsx#L133) | button | "Search events" | onClick |
| [EventsPage.tsx:144](../src/pages/EventsPage.tsx#L144) | button | "Filter and sort" | onClick |
| [EventsPage.tsx:155](../src/pages/EventsPage.tsx#L155) | input | "Search events" | onChange |
| [EventsPage.tsx:167](../src/pages/EventsPage.tsx#L167) | select |  {sorts.map((s) =&gt; ( &lt;option key={s}&gt;{s}&lt;/option&gt; ))}  | onChange |
| [EventsPage.tsx:188](../src/pages/EventsPage.tsx#L188) | input | {f.from} | onChange |
| [EventsPage.tsx:192](../src/pages/EventsPage.tsx#L192) | input | {f.to} | onChange |
| [EventsPage.tsx:199](../src/pages/EventsPage.tsx#L199) | button |  {k === 'project' ? map.get(v) : v} ×  | onClick |
| [EventsPage.tsx:203](../src/pages/EventsPage.tsx#L203) | button | Clear filters  | onClick |
| [EventsPage.tsx:227](../src/pages/EventsPage.tsx#L227) | button |  &lt;span className="ev-icon"&gt; &lt;Trophy /&gt; &lt;/span&gt; &lt;span className="ev-copy"&gt; &lt;strong&gt;{e.name} | onClick |
| [EventsPage.tsx:240](../src/pages/EventsPage.tsx#L240) | button | {'Actions for ' + e.name} | onClick |
| [EventsPage.tsx:254](../src/pages/EventsPage.tsx#L254) | button |  {next.title} · {' '} {new Date(next.at).toLocaleDateString(undefined, { timeZone: zone, month: 'short', day: 'numeric', | onClick |
| [EventsPage.tsx:266](../src/pages/EventsPage.tsx#L266) | button |  &lt;FolderKanban /&gt; {map.get(e.project)}  | onClick |
| [EventsPage.tsx:276](../src/pages/EventsPage.tsx#L276) | button | Edit | onClick |
| [EventsPage.tsx:277](../src/pages/EventsPage.tsx#L277) | button | Duplicate | onClick |
| [EventsPage.tsx:278](../src/pages/EventsPage.tsx#L278) | button |  {archive ? 'Restore' : 'Archive'}  | onClick |
| [EventsPage.tsx:292](../src/pages/EventsPage.tsx#L292) | button | Export | onClick |
| [EventsPage.tsx:293](../src/pages/EventsPage.tsx#L293) | button | Delete  | onClick |
| [EventsPage.tsx:302](../src/pages/EventsPage.tsx#L302) | button | Show more events ( {list.length - limit} ) | onClick |
| [EventsPage.tsx:321](../src/pages/EventsPage.tsx#L321) | dialog | "Delete event" | onCancel |
| [EventsPage.tsx:325](../src/pages/EventsPage.tsx#L325) | button | Cancel  | onClick |
| [EventsPage.tsx:328](../src/pages/EventsPage.tsx#L328) | button | Delete event  | onClick |
| [EventsPage.tsx:387](../src/pages/EventsPage.tsx#L387) | button |  {status}  | onClick |
| [EventsPage.tsx:397](../src/pages/EventsPage.tsx#L397) | button | My events | onClick |
| [EventsPage.tsx:412](../src/pages/EventsPage.tsx#L412) | button |  &lt;Plus /&gt; Add event  | onClick |
| [EventsPage.tsx:418](../src/pages/EventsPage.tsx#L418) | button |  {t}  | onClick |
| [EventsPage.tsx:433](../src/pages/EventsPage.tsx#L433) | button | Undo  | onClick |
| [EventsPage.tsx:440](../src/pages/EventsPage.tsx#L440) | button | Dismiss | onClick |
| [EventsPage.tsx:467](../src/pages/EventsPage.tsx#L467) | button | {a.label} | onClick |
| [EventsPage.tsx:472](../src/pages/EventsPage.tsx#L472) | button |  {all ? 'Show less' : 'View all actions'}  | onClick |
| [EventsPage.tsx:484](../src/pages/EventsPage.tsx#L484) | button | View all upcoming &lt;ChevronRight /&gt;  | onClick |
| [EventsPage.tsx:507](../src/pages/EventsPage.tsx#L507) | button | "Add waiting item" | onClick |
| [EventsPage.tsx:517](../src/pages/EventsPage.tsx#L517) | select | "Choose an event" | onChange |
| [EventsPage.tsx:536](../src/pages/EventsPage.tsx#L536) | button |  &lt;span className="ev-copy"&gt; &lt;strong&gt;{w.title}&lt;/strong&gt; &lt;small&gt; {w.event.name} · {w.waiting?.pers | onClick |
| [Calendar.tsx:21](../src/events/Calendar.tsx#L21) | button |  &lt;span className="ev-date"&gt; {date.toLocaleString(undefined, { month: 'short' })} &lt;b&gt;{date.getDate()}&lt;/b&g | onClick |
| [Calendar.tsx:84](../src/events/Calendar.tsx#L84) | button | "Previous period" | onClick |
| [Calendar.tsx:92](../src/events/Calendar.tsx#L92) | button | "Next period" | onClick |
| [Calendar.tsx:95](../src/events/Calendar.tsx#L95) | button | Today | onClick |
| [Calendar.tsx:98](../src/events/Calendar.tsx#L98) | select | "Calendar event type" | onChange |
| [Calendar.tsx:109](../src/events/Calendar.tsx#L109) | button |  {c}  | onClick |
| [Calendar.tsx:128](../src/events/Calendar.tsx#L128) | button | {label(date) + ' · ' + items.length + ' dates'} | onClick |
| [Calendar.tsx:149](../src/events/Calendar.tsx#L149) | button |  &lt;Plus /&gt; Add on this date  | onClick |
| [Capture.tsx:248](../src/events/Capture.tsx#L248) | button | "Zoom out" | onClick |
| [Capture.tsx:251](../src/events/Capture.tsx#L251) | button | "Zoom in" | onClick |
| [Capture.tsx:254](../src/events/Capture.tsx#L254) | button | "Rotate" | onClick |
| [Capture.tsx:263](../src/events/Capture.tsx#L263) | button | Previous  | onClick |
| [Capture.tsx:269](../src/events/Capture.tsx#L269) | button | Next  | onClick |
| [Capture.tsx:341](../src/events/Capture.tsx#L341) | input | "Choose poster" | onChange |
| [Capture.tsx:352](../src/events/Capture.tsx#L352) | input | "Camera file" | onChange |
| [Capture.tsx:365](../src/events/Capture.tsx#L365) | button |  &lt;ImageUp /&gt; Choose a file or drop it here  | onClick |
| [Capture.tsx:373](../src/events/Capture.tsx#L373) | button | Replace  | onClick |
| [Capture.tsx:376](../src/events/Capture.tsx#L376) | button |  &lt;Trash2 /&gt; Remove  | onClick |
| [Capture.tsx:399](../src/events/Capture.tsx#L399) | button |  &lt;Camera /&gt; Camera  | onClick |
| [Capture.tsx:407](../src/events/Capture.tsx#L407) | select |  &lt;option value=""&gt;Select a document&lt;/option&gt; {uploads .filter((u) =&gt; /\.(?:pdf\|jpe?g\|png\|webp)$/i.test | onChange |
| [Capture.tsx:441](../src/events/Capture.tsx#L441) | input | "https://" | onChange |
| [Capture.tsx:448](../src/events/Capture.tsx#L448) | textarea | "WhatsApp, email or group message…" | onChange |
| [Capture.tsx:457](../src/events/Capture.tsx#L457) | button |  &lt;ClipboardPaste /&gt; Paste  | onClick |
| [Capture.tsx:470](../src/events/Capture.tsx#L470) | button | Clear | onClick |
| [Capture.tsx:473](../src/events/Capture.tsx#L473) | a |  {domain} ↗  | href |
| [Capture.tsx:485](../src/events/Capture.tsx#L485) | button | "Full screen" | onClick |
| [Capture.tsx:489](../src/events/Capture.tsx#L489) | dialog |  &lt;button onClick={() =&gt; dialog.current?.close()}&gt;Close preview&lt;/button&gt; {controls} {viewer}  | Form / component |
| [Capture.tsx:490](../src/events/Capture.tsx#L490) | button | Close preview | onClick |
| [Capture.tsx:495](../src/events/Capture.tsx#L495) | button |  &lt;Upload /&gt; Save source to Vault  | onClick |
| [Capture.tsx:532](../src/events/Capture.tsx#L532) | button | Cancel import | onClick |
| [Capture.tsx:534](../src/events/Capture.tsx#L534) | button |  {error ? 'Retry' : isLink ? 'Import event' : 'Extract details'}  | onClick |
| [Capture.tsx:542](../src/events/Capture.tsx#L542) | button | Continue manually | onClick |
| [Capture.tsx:546](../src/events/Capture.tsx#L546) | button |  {part.trim().slice(0, 90)}  | onClick |
| [Capture.tsx:552](../src/events/Capture.tsx#L552) | summary | Extracted text | Native disclosure |
| [Editor.tsx:57](../src/events/Editor.tsx#L57) | select |  {!required && &lt;option value=""&gt;Not specified&lt;/option&gt;} {options.map((v) =&gt; ( &lt;option key={v}&gt;{v}&l | Field props |
| [Editor.tsx:64](../src/events/Editor.tsx#L64) | textarea | textarea | Field props |
| [Editor.tsx:66](../src/events/Editor.tsx#L66) | input | input | Field props |
| [Editor.tsx:69](../src/events/Editor.tsx#L69) | a | Open link &lt;ExternalLink size={14} /&gt;  | href |
| [Editor.tsx:268](../src/events/Editor.tsx#L268) | Field | {name} | set |
| [Editor.tsx:281](../src/events/Editor.tsx#L281) | button |  &lt;TriangleAlert /&gt; Please confirm  | onClick |
| [Editor.tsx:288](../src/events/Editor.tsx#L288) | summary | Source | Native disclosure |
| [Editor.tsx:451](../src/events/Editor.tsx#L451) | Field | {name} | set |
| [Editor.tsx:466](../src/events/Editor.tsx#L466) | button |  {file?.fileName \|\| 'Vault file unavailable'}  | onClick |
| [Editor.tsx:485](../src/events/Editor.tsx#L485) | button | Unlink | onClick |
| [Editor.tsx:494](../src/events/Editor.tsx#L494) | select |  &lt;option value=""&gt;Choose file&lt;/option&gt; {uploads .filter((u) =&gt; !ids.includes(u.id)) .map((u) =&gt; ( &lt; | onChange |
| [Editor.tsx:515](../src/events/Editor.tsx#L515) | input | input | onChange |
| [Editor.tsx:551](../src/events/Editor.tsx#L551) | button |  &lt;ArrowLeft /&gt; My events  | onClick |
| [Editor.tsx:563](../src/events/Editor.tsx#L563) | button |  &lt;Icon /&gt; {m}  | onClick |
| [Editor.tsx:595](../src/events/Editor.tsx#L595) | a |  {data.source}  | href |
| [Editor.tsx:624](../src/events/Editor.tsx#L624) | Field | "Registration deadline" | set |
| [Editor.tsx:632](../src/events/Editor.tsx#L632) | input | {reg?.date.slice(11) \|\| ''} | onChange |
| [Editor.tsx:649](../src/events/Editor.tsx#L649) | input | {smart ? 'Location' : 'Venue'} | onChange |
| [Editor.tsx:667](../src/events/Editor.tsx#L667) | select |  &lt;option value=""&gt;No project&lt;/option&gt; {projects .filter( (p) =&gt; p.id === data.project \|\| p.name.toLower | onChange |
| [Editor.tsx:686](../src/events/Editor.tsx#L686) | input | "Search projects" | onChange |
| [Editor.tsx:707](../src/events/Editor.tsx#L707) | button | Confirm {labels[k]} | onClick |
| [Editor.tsx:715](../src/events/Editor.tsx#L715) | button |  {expanded ? 'Hide details' : 'More details'} &lt;ChevronDown /&gt;  | onClick |
| [Editor.tsx:722](../src/events/Editor.tsx#L722) | summary | Event information | Native disclosure |
| [Editor.tsx:736](../src/events/Editor.tsx#L736) | summary | Registration | Native disclosure |
| [Editor.tsx:756](../src/events/Editor.tsx#L756) | summary | Team | Native disclosure |
| [Editor.tsx:765](../src/events/Editor.tsx#L765) | select |  &lt;option value=""&gt;Choose members&lt;/option&gt; {Array.from( new Set(ctx.events.flatMap((e) =&gt; e.members.split( | onChange |
| [Editor.tsx:787](../src/events/Editor.tsx#L787) | summary | Location and contacts | Native disclosure |
| [Editor.tsx:798](../src/events/Editor.tsx#L798) | summary | Submission requirements | Native disclosure |
| [Editor.tsx:814](../src/events/Editor.tsx#L814) | summary | Additional information | Native disclosure |
| [Editor.tsx:835](../src/events/Editor.tsx#L835) | button |  &lt;Plus /&gt; Add milestone  | onClick |
| [Editor.tsx:847](../src/events/Editor.tsx#L847) | button | Review registration & team  | onClick |
| [Editor.tsx:859](../src/events/Editor.tsx#L859) | Field | "Milestone type" | set |
| [Editor.tsx:866](../src/events/Editor.tsx#L866) | Field | "Milestone title" | set |
| [Editor.tsx:871](../src/events/Editor.tsx#L871) | Field | "Deadline" | set |
| [Editor.tsx:879](../src/events/Editor.tsx#L879) | select |  &lt;option value=""&gt;No task&lt;/option&gt; {tasks .filter( (t) =&gt; !t.isDeleted && !data.milestones.some((x) =&gt; | onChange |
| [Editor.tsx:898](../src/events/Editor.tsx#L898) | input | input | onChange |
| [Editor.tsx:906](../src/events/Editor.tsx#L906) | input | input | onChange |
| [Editor.tsx:913](../src/events/Editor.tsx#L913) | button |  &lt;Trash2 /&gt; Remove milestone  | onClick |
| [Editor.tsx:932](../src/events/Editor.tsx#L932) | button |  &lt;Plus /&gt; Add waiting item  | onClick |
| [Editor.tsx:948](../src/events/Editor.tsx#L948) | Field | "Waiting item" | set |
| [Editor.tsx:953](../src/events/Editor.tsx#L953) | Field | "Responsible person or organization" | set |
| [Editor.tsx:958](../src/events/Editor.tsx#L958) | Field | "Follow-up date" | set |
| [Editor.tsx:964](../src/events/Editor.tsx#L964) | Field | "Response status" | set |
| [Editor.tsx:972](../src/events/Editor.tsx#L972) | button |  &lt;Trash2 /&gt; Remove item  | onClick |
| [Editor.tsx:982](../src/events/Editor.tsx#L982) | summary | Results, files & certificates | Native disclosure |
| [Editor.tsx:988](../src/events/Editor.tsx#L988) | summary | Participation & submission history | Native disclosure |
| [Editor.tsx:1013](../src/events/Editor.tsx#L1013) | button | Cancel  | onClick |
| [Editor.tsx:1016](../src/events/Editor.tsx#L1016) | button |  &lt;Save /&gt; Save event  | onClick |
| [Editor.tsx:1023](../src/events/Editor.tsx#L1023) | dialog |  {leaving ? ( &lt;&gt; &lt;h2&gt;Keep your changes?&lt;/h2&gt; &lt;p&gt;Drafts stay on this device. Vault uploads are ke | onCancel |
| [Editor.tsx:1029](../src/events/Editor.tsx#L1029) | button | Save draft  | onClick |
| [Editor.tsx:1049](../src/events/Editor.tsx#L1049) | button | Discard changes  | onClick |
| [Editor.tsx:1057](../src/events/Editor.tsx#L1057) | button | Continue editing | onClick |
| [Editor.tsx:1068](../src/events/Editor.tsx#L1068) | button | Open existing event | onClick |
| [Editor.tsx:1069](../src/events/Editor.tsx#L1069) | button | Update existing event  | onClick |
| [Editor.tsx:1139](../src/events/Editor.tsx#L1139) | button | Save as separate event  | onClick |
| [Editor.tsx:1147](../src/events/Editor.tsx#L1147) | button | Cancel | onClick |
| [EventsContext.tsx:323](../src/events/EventsContext.tsx#L323) | button |  {a.event.name} · {a.title}  | onClick |
| [Profile.tsx:82](../src/events/Profile.tsx#L82) | summary | Participation profile | Native disclosure |
| [Profile.tsx:94](../src/events/Profile.tsx#L94) | input | {info[k] \|\| ''} | onChange |
| [Profile.tsx:99](../src/events/Profile.tsx#L99) | button | {'Copy ' + k} | onClick |
| [Profile.tsx:111](../src/events/Profile.tsx#L111) | Copy | Copy | Form / component |
| [Profile.tsx:117](../src/events/Profile.tsx#L117) | button | Use team in event  | onClick |
| [Profile.tsx:127](../src/events/Profile.tsx#L127) | input | {password} | onChange |
| [Profile.tsx:134](../src/events/Profile.tsx#L134) | button |  {locked ? 'Unlock profile' : 'Save profile'}  | onClick |
| [Profile.tsx:137](../src/events/Profile.tsx#L137) | button | Remove profile  | onClick |
| [Workspace.tsx:42](../src/events/Workspace.tsx#L42) | summary | {title} | Native disclosure |
| [Workspace.tsx:50](../src/events/Workspace.tsx#L50) | a |  {title} ↗  | href |
| [Workspace.tsx:62](../src/events/Workspace.tsx#L62) | button | Copy {k}  | onClick |
| [Workspace.tsx:93](../src/events/Workspace.tsx#L93) | form |  &lt;div className="ev-fields"&gt; {Object.entries(labels).map(([key, label]) =&gt; { const [text, type = 'text'] = labe | onSubmit |
| [Workspace.tsx:128](../src/events/Workspace.tsx#L128) | textarea | textarea | Form / component |
| [Workspace.tsx:130](../src/events/Workspace.tsx#L130) | input | input | Field props |
| [Workspace.tsx:143](../src/events/Workspace.tsx#L143) | button | {save} | Form submit |
| [Workspace.tsx:150](../src/events/Workspace.tsx#L150) | Form | {labels} | submit |
| [Workspace.tsx:206](../src/events/Workspace.tsx#L206) | button | {next.title} → | onClick |
| [Workspace.tsx:213](../src/events/Workspace.tsx#L213) | Link | "Registration" | url |
| [Workspace.tsx:214](../src/events/Workspace.tsx#L214) | Link | "Official website" | url |
| [Workspace.tsx:221](../src/events/Workspace.tsx#L221) | button | Add or edit milestones  | onClick |
| [Workspace.tsx:230](../src/events/Workspace.tsx#L230) | button | {x.title} | onClick |
| [Workspace.tsx:236](../src/events/Workspace.tsx#L236) | button | Open submission  | onClick |
| [Workspace.tsx:242](../src/events/Workspace.tsx#L242) | button |  {m.done ? 'Reopen' : 'Mark complete'}  | onClick |
| [Workspace.tsx:251](../src/events/Workspace.tsx#L251) | button | Set follow-up | onClick |
| [Workspace.tsx:257](../src/events/Workspace.tsx#L257) | summary | Proof | Native disclosure |
| [Workspace.tsx:258](../src/events/Workspace.tsx#L258) | Slot | "Milestone proof" | Form / component |
| [Workspace.tsx:277](../src/events/Workspace.tsx#L277) | Info | {{ problemTitle: 'Title', problemId: 'Statement ID', constraints: 'Constraints\|area', guidelines: 'Submission guideline | Form / component |
| [Workspace.tsx:285](../src/events/Workspace.tsx#L285) | Slot | "Official document" | Form / component |
| [Workspace.tsx:294](../src/events/Workspace.tsx#L294) | button | Open project &lt;ExternalLink /&gt;  | onClick |
| [Workspace.tsx:301](../src/events/Workspace.tsx#L301) | select |  &lt;option value=""&gt;No project&lt;/option&gt; {projects.map((p) =&gt; ( &lt;option key={p.id} value={p.id}&gt; {p.na | onChange |
| [Workspace.tsx:323](../src/events/Workspace.tsx#L323) | Info | {{ personal: 'Personal notes\|area', instructions: 'Organizer instructions\|area', questions: 'Questions\|area', importa | Form / component |
| [Workspace.tsx:336](../src/events/Workspace.tsx#L336) | select |  &lt;option value=""&gt;No note&lt;/option&gt; {notes.map((n) =&gt; ( &lt;option key={n.id} value={n.id}&gt; {n.title} & | onChange |
| [Workspace.tsx:353](../src/events/Workspace.tsx#L353) | button | Open Notes | onClick |
| [Workspace.tsx:355](../src/events/Workspace.tsx#L355) | input | input | onChange |
| [Workspace.tsx:370](../src/events/Workspace.tsx#L370) | Copy | {{ Event: e.name, Project: project?.name \|\| '', Team: e.team, 'Registration ID': e.registrationId, Abstract: info.abst | Form / component |
| [Workspace.tsx:437](../src/events/Workspace.tsx#L437) | button |  &lt;Icon color={ inactive ? 'gray' : problems.length ? '#e09b31' : Icon === Clock ? '#469beb' : '#12b981' } /&gt; &lt;s | onClick |
| [Workspace.tsx:456](../src/events/Workspace.tsx#L456) | summary | Edit requirement | Native disclosure |
| [Workspace.tsx:457](../src/events/Workspace.tsx#L457) | Form | { i.date.length === 10 ? { ...requirementLabels, date: 'Deadline\|date' } : requirementLabels } | submit |
| [Workspace.tsx:478](../src/events/Workspace.tsx#L478) | select | "member" | Form / component |
| [Workspace.tsx:489](../src/events/Workspace.tsx#L489) | select | "status" | Form / component |
| [Workspace.tsx:496](../src/events/Workspace.tsx#L496) | input | "required" | Form / component |
| [Workspace.tsx:501](../src/events/Workspace.tsx#L501) | button | Move up  | onClick |
| [Workspace.tsx:504](../src/events/Workspace.tsx#L504) | button | Move down  | onClick |
| [Workspace.tsx:507](../src/events/Workspace.tsx#L507) | button | Remove requirement  | onClick |
| [Workspace.tsx:519](../src/events/Workspace.tsx#L519) | Link | "Open link" | url |
| [Workspace.tsx:524](../src/events/Workspace.tsx#L524) | button | Mark received  | onClick |
| [Workspace.tsx:536](../src/events/Workspace.tsx#L536) | button | Confirm registration  | onClick |
| [Workspace.tsx:575](../src/events/Workspace.tsx#L575) | select | "Round" | onChange |
| [Workspace.tsx:584](../src/events/Workspace.tsx#L584) | button | Add round  | onClick |
| [Workspace.tsx:593](../src/events/Workspace.tsx#L593) | button | Duplicate requirements  | onClick |
| [Workspace.tsx:620](../src/events/Workspace.tsx#L620) | button | Use suggested checklist | onClick |
| [Workspace.tsx:632](../src/events/Workspace.tsx#L632) | summary | Round settings | Native disclosure |
| [Workspace.tsx:633](../src/events/Workspace.tsx#L633) | Form | {{ name: 'Round name *', date: 'Submission deadline\|datetime-local', portal: 'Submission portal\|url', instructions: 'I | submit |
| [Workspace.tsx:652](../src/events/Workspace.tsx#L652) | input | "needsDate" | Form / component |
| [Workspace.tsx:656](../src/events/Workspace.tsx#L656) | input | "needsInstructions" | Form / component |
| [Workspace.tsx:664](../src/events/Workspace.tsx#L664) | button |  {r.archived ? 'Restore round' : 'Archive round'}  | onClick |
| [Workspace.tsx:692](../src/events/Workspace.tsx#L692) | form |  &lt;select aria-label="Requirement type" name="kind"&gt; {kinds.map((k) =&gt; ( &lt;option key={k}&gt;{k}&lt;/option&gt | onSubmit |
| [Workspace.tsx:700](../src/events/Workspace.tsx#L700) | select | "Requirement type" | Form / component |
| [Workspace.tsx:705](../src/events/Workspace.tsx#L705) | button | Add requirement | Form submit |
| [Workspace.tsx:709](../src/events/Workspace.tsx#L709) | Link | "Open submission portal" | url |
| [Workspace.tsx:711](../src/events/Workspace.tsx#L711) | Form | {{ portal: 'Submission link *\|url' }} | submit |
| [Workspace.tsx:728](../src/events/Workspace.tsx#L728) | Form | { urlKind(i.kind) ? { url: 'URL *\|url' } : confirmKind(i.kind) ? { notes: 'Confirmation details' } : { text: 'Text *\|a | submit |
| [Workspace.tsx:754](../src/events/Workspace.tsx#L754) | Form | {{ text: 'Abstract text\|area' }} | submit |
| [Workspace.tsx:772](../src/events/Workspace.tsx#L772) | Slot | { i.kind === 'Demo video' ? 'video' : i.kind === 'Pitch deck' ? 'PPT' : i.name } | Form / component |
| [Workspace.tsx:785](../src/events/Workspace.tsx#L785) | Slot | "PDF preview" | Form / component |
| [Workspace.tsx:798](../src/events/Workspace.tsx#L798) | Slot | "Submission proof" | Form / component |
| [Workspace.tsx:799](../src/events/Workspace.tsx#L799) | Form | {{ ack: 'Acknowledgement number', id: 'Submission ID', url: 'Confirmation link\|url', time: 'Submission timestamp\|datet | submit |
| [Workspace.tsx:815](../src/events/Workspace.tsx#L815) | button | Mark manually submitted  | onClick |
| [Workspace.tsx:844](../src/events/Workspace.tsx#L844) | summary | Submitted · {new Date(h.at).toLocaleString()} | Native disclosure |
| [Workspace.tsx:849](../src/events/Workspace.tsx#L849) | Link | "Submitted portal" | url |
| [Workspace.tsx:860](../src/events/Workspace.tsx#L860) | View | View | Form / component |
| [Workspace.tsx:906](../src/events/Workspace.tsx#L906) | Form | {{ team: 'Team name' }} | submit |
| [Workspace.tsx:919](../src/events/Workspace.tsx#L919) | select | "mode" | Form / component |
| [Workspace.tsx:926](../src/events/Workspace.tsx#L926) | select | "leader" | Form / component |
| [Workspace.tsx:937](../src/events/Workspace.tsx#L937) | select |  &lt;option value="" disabled&gt; Choose member &lt;/option&gt; {others.map((x, i) =&gt; ( &lt;option key={i} value={i}& | onChange |
| [Workspace.tsx:958](../src/events/Workspace.tsx#L958) | Form | {memberLabels} | submit |
| [Workspace.tsx:973](../src/events/Workspace.tsx#L973) | button |  {i.name} · {i.received ? 'Received' : 'Waiting'}  | onClick |
| [Workspace.tsx:980](../src/events/Workspace.tsx#L980) | Form | {memberLabels} | submit |
| [Workspace.tsx:992](../src/events/Workspace.tsx#L992) | Copy | {{ 'registration details': Object.keys(memberLabels) .map((k) =&gt; p[k]) .filter(Boolean) .join('\n'), }} | Form / component |
| [Workspace.tsx:1001](../src/events/Workspace.tsx#L1001) | button |  {p.confirmed ? 'Reopen confirmation' : 'Confirm member'}  | onClick |
| [Workspace.tsx:1010](../src/events/Workspace.tsx#L1010) | button | Remove member  | onClick |
| [Workspace.tsx:1051](../src/events/Workspace.tsx#L1051) | Link | "Map" | url |
| [Workspace.tsx:1052](../src/events/Workspace.tsx#L1052) | Link | "GitHub" | url |
| [Workspace.tsx:1053](../src/events/Workspace.tsx#L1053) | Link | "Demo" | url |
| [Workspace.tsx:1054](../src/events/Workspace.tsx#L1054) | Link | "Prototype" | url |
| [Workspace.tsx:1058](../src/events/Workspace.tsx#L1058) | Info | {{ demo: 'Demo link\|url', prototype: 'Prototype link\|url', script: 'Presentation script\|area', jury: 'Jury notes\|are | Form / component |
| [Workspace.tsx:1081](../src/events/Workspace.tsx#L1081) | Slot | {k} | Form / component |
| [Workspace.tsx:1092](../src/events/Workspace.tsx#L1092) | input | input | onChange |
| [Workspace.tsx:1103](../src/events/Workspace.tsx#L1103) | button | Rename  | onClick |
| [Workspace.tsx:1114](../src/events/Workspace.tsx#L1114) | button | Remove  | onClick |
| [Workspace.tsx:1125](../src/events/Workspace.tsx#L1125) | button | Add item  | onClick |
| [Workspace.tsx:1158](../src/events/Workspace.tsx#L1158) | Form | {{ rank: 'Rank', prizeAmount: 'Prize amount\|number', award: 'Award', date: 'Result date\|date', feedback: 'Judge feedba | submit |
| [Workspace.tsx:1181](../src/events/Workspace.tsx#L1181) | select | "outcome" | Form / component |
| [Workspace.tsx:1204](../src/events/Workspace.tsx#L1204) | Slot | "Certificate" | Form / component |
| [Workspace.tsx:1205](../src/events/Workspace.tsx#L1205) | Slot | "Participation proof" | Form / component |
| [Workspace.tsx:1217](../src/events/Workspace.tsx#L1217) | Form | {Object.fromEntries(Object.entries(costs).map(([k, v]) =&gt; [k, v + '\|number']))} | submit |
| [Workspace.tsx:1224](../src/events/Workspace.tsx#L1224) | select | "currency" | Form / component |
| [Workspace.tsx:1237](../src/events/Workspace.tsx#L1237) | input | input | onChange |
| [Workspace.tsx:1251](../src/events/Workspace.tsx#L1251) | button |  {e.archived ? 'Restore event' : 'Archive event'}  | onClick |
| [Workspace.tsx:1318](../src/events/Workspace.tsx#L1318) | button |  &lt;ArrowLeft /&gt; My events  | onClick |
| [Workspace.tsx:1332](../src/events/Workspace.tsx#L1332) | summary | "Event actions" | Native disclosure |
| [Workspace.tsx:1341](../src/events/Workspace.tsx#L1341) | button | Edit event | onClick |
| [Workspace.tsx:1344](../src/events/Workspace.tsx#L1344) | select |  {[...stages, 'Custom'].map((x) =&gt; ( &lt;option key={x}&gt;{x}&lt;/option&gt; ))}  | onChange |
| [Workspace.tsx:1357](../src/events/Workspace.tsx#L1357) | button | Copy event link  | onClick |
| [Workspace.tsx:1369](../src/events/Workspace.tsx#L1369) | button | Duplicate event | onClick |
| [Workspace.tsx:1370](../src/events/Workspace.tsx#L1370) | button |  {e.archived ? 'Restore event' : 'Archive event'}  | onClick |
| [Workspace.tsx:1379](../src/events/Workspace.tsx#L1379) | button | Export event | onClick |
| [Workspace.tsx:1380](../src/events/Workspace.tsx#L1380) | button | Delete event  | onClick |
| [Workspace.tsx:1397](../src/events/Workspace.tsx#L1397) | button |  {project.name} &lt;ExternalLink /&gt;  | onClick |
| [Workspace.tsx:1420](../src/events/Workspace.tsx#L1420) | button |  {t}  | onClick |
| [Workspace.tsx:1435](../src/events/Workspace.tsx#L1435) | button | "Dismiss" | onClick |
| [WorkspaceFiles.tsx:108](../src/events/WorkspaceFiles.tsx#L108) | dialog |  &lt;strong&gt;{v.name}&lt;/strong&gt; &lt;div className="ev-line"&gt; {v.pages && ( &lt;&gt; &lt;button disabled={page  | onCancel |
| [WorkspaceFiles.tsx:121](../src/events/WorkspaceFiles.tsx#L121) | button | Previous  | onClick |
| [WorkspaceFiles.tsx:125](../src/events/WorkspaceFiles.tsx#L125) | button | Next  | onClick |
| [WorkspaceFiles.tsx:130](../src/events/WorkspaceFiles.tsx#L130) | button | "Zoom out" | onClick |
| [WorkspaceFiles.tsx:133](../src/events/WorkspaceFiles.tsx#L133) | button | "Zoom in" | onClick |
| [WorkspaceFiles.tsx:137](../src/events/WorkspaceFiles.tsx#L137) | button | Fullscreen  | onClick |
| [WorkspaceFiles.tsx:148](../src/events/WorkspaceFiles.tsx#L148) | button | Download | onClick |
| [WorkspaceFiles.tsx:149](../src/events/WorkspaceFiles.tsx#L149) | button | Close | onClick |
| [WorkspaceFiles.tsx:185](../src/events/WorkspaceFiles.tsx#L185) | button |  {label}  | onClick |
| [WorkspaceFiles.tsx:188](../src/events/WorkspaceFiles.tsx#L188) | button | Download  | onClick |
| [WorkspaceFiles.tsx:216](../src/events/WorkspaceFiles.tsx#L216) | button |  &lt;img src={url} alt="Embedded presentation thumbnail" /&gt;  | onClick |
| [WorkspaceFiles.tsx:350](../src/events/WorkspaceFiles.tsx#L350) | View | View | Form / component |
| [WorkspaceFiles.tsx:351](../src/events/WorkspaceFiles.tsx#L351) | button |  {a.final === v.id ? 'Unmark final' : 'Mark final'}  | onClick |
| [WorkspaceFiles.tsx:356](../src/events/WorkspaceFiles.tsx#L356) | summary | Version history ( {a.versions.length} ) | Native disclosure |
| [WorkspaceFiles.tsx:374](../src/events/WorkspaceFiles.tsx#L374) | View | View | Form / component |
| [WorkspaceFiles.tsx:376](../src/events/WorkspaceFiles.tsx#L376) | button | Restore v {index + 1} | onClick |
| [WorkspaceFiles.tsx:378](../src/events/WorkspaceFiles.tsx#L378) | button | Use for submission | onClick |
| [WorkspaceFiles.tsx:384](../src/events/WorkspaceFiles.tsx#L384) | summary | Manage file | Native disclosure |
| [WorkspaceFiles.tsx:386](../src/events/WorkspaceFiles.tsx#L386) | button | Rename  | onClick |
| [WorkspaceFiles.tsx:394](../src/events/WorkspaceFiles.tsx#L394) | button | Move  | onClick |
| [WorkspaceFiles.tsx:402](../src/events/WorkspaceFiles.tsx#L402) | button | Copy file link  | onClick |
| [WorkspaceFiles.tsx:417](../src/events/WorkspaceFiles.tsx#L417) | button | Remove from event  | onClick |
| [WorkspaceFiles.tsx:438](../src/events/WorkspaceFiles.tsx#L438) | input | {'Upload ' + title} | onChange |
| [WorkspaceFiles.tsx:450](../src/events/WorkspaceFiles.tsx#L450) | button |  {v ? 'Upload new version' : title === 'Submission proof' ? 'Attach receipt' : 'Add ' + title}  | onClick |
| [WorkspaceFiles.tsx:457](../src/events/WorkspaceFiles.tsx#L457) | button | Cancel upload | onClick |
| [WorkspaceFiles.tsx:458](../src/events/WorkspaceFiles.tsx#L458) | button | Retry | onClick |
| [WorkspaceFiles.tsx:461](../src/events/WorkspaceFiles.tsx#L461) | summary | Vault & version notes | Native disclosure |
| [WorkspaceFiles.tsx:464](../src/events/WorkspaceFiles.tsx#L464) | input | {memo} | onChange |
| [WorkspaceFiles.tsx:469](../src/events/WorkspaceFiles.tsx#L469) | select |  &lt;option value=""&gt;Select file&lt;/option&gt; {uploads.map((u) =&gt; ( &lt;option key={u.id} value={u.id}&gt; {u.fi | onChange |
| [WorkspaceFiles.tsx:548](../src/events/WorkspaceFiles.tsx#L548) | input | input | onChange |
| [WorkspaceFiles.tsx:569](../src/events/WorkspaceFiles.tsx#L569) | button | Remove offline copy  | onClick |
| [WorkspaceFiles.tsx:583](../src/events/WorkspaceFiles.tsx#L583) | Slot | {a.name} | Form / component |
| [WorkspaceFiles.tsx:587](../src/events/WorkspaceFiles.tsx#L587) | button |  {selected.length && selected.every( ([, a]) =&gt; a.versions.find((v) =&gt; v.id === a.current)?.vault && cached[a.curr | onClick |
| [WorkspaceFiles.tsx:595](../src/events/WorkspaceFiles.tsx#L595) | button | Download Event Kit as ZIP  | onClick |
| [WorkspaceFiles.tsx:598](../src/events/WorkspaceFiles.tsx#L598) | button | Open presentation mode | onClick |
| [WorkspaceFiles.tsx:600](../src/events/WorkspaceFiles.tsx#L600) | dialog |  &lt;h2&gt;{e.name}&lt;/h2&gt; &lt;button onClick={() =&gt; dialog.current?.close()}&gt;Close presentation&lt;/button&gt | Form / component |
| [WorkspaceFiles.tsx:602](../src/events/WorkspaceFiles.tsx#L602) | button | Close presentation | onClick |
| [WorkspaceFiles.tsx:606](../src/events/WorkspaceFiles.tsx#L606) | View | View | Form / component |
| [WorkspaceFiles.tsx:613](../src/events/WorkspaceFiles.tsx#L613) | a |  {index ? 'Prototype' : 'Demo'} ↗  | href |
| [WorkspaceFiles.tsx:619](../src/events/WorkspaceFiles.tsx#L619) | button | Fullscreen  | onClick |
| [NovaChat.tsx:47](../src/components/ai/NovaChat.tsx#L47) | button | {state} | onClick |
| [NovaChat.tsx:51](../src/components/ai/NovaChat.tsx#L51) | Copy | Copy | Form / component |
| [NovaChat.tsx:67](../src/components/ai/NovaChat.tsx#L67) | a | {label} | href |
| [NovaChat.tsx:264](../src/components/ai/NovaChat.tsx#L264) | button | "Open Nova" | onClick |
| [NovaChat.tsx:269](../src/components/ai/NovaChat.tsx#L269) | button | "Chat history" | onClick |
| [NovaChat.tsx:272](../src/components/ai/NovaChat.tsx#L272) | button | "New chat" | onClick |
| [NovaChat.tsx:273](../src/components/ai/NovaChat.tsx#L273) | button | {expanded ? 'Shrink' : 'Expand'} | onClick |
| [NovaChat.tsx:274](../src/components/ai/NovaChat.tsx#L274) | button | "Minimize" | onClick |
| [NovaChat.tsx:277](../src/components/ai/NovaChat.tsx#L277) | input | "Search chats" | onChange |
| [NovaChat.tsx:282](../src/components/ai/NovaChat.tsx#L282) | button | {c.title} | onClick |
| [NovaChat.tsx:283](../src/components/ai/NovaChat.tsx#L283) | button | "Rename" | onClick |
| [NovaChat.tsx:292](../src/components/ai/NovaChat.tsx#L292) | button | {c.pinned ? 'Unpin' : 'Pin'} | onClick |
| [NovaChat.tsx:298](../src/components/ai/NovaChat.tsx#L298) | button | "Delete chat" | onClick |
| [NovaChat.tsx:314](../src/components/ai/NovaChat.tsx#L314) | button | {text.trim()} … | onClick |
| [NovaChat.tsx:318](../src/components/ai/NovaChat.tsx#L318) | button | Search Wikipedia for “ {m.publicTopic} ” → | onClick |
| [NovaChat.tsx:320](../src/components/ai/NovaChat.tsx#L320) | button | {m.actionButton.label} → | onClick |
| [NovaChat.tsx:326](../src/components/ai/NovaChat.tsx#L326) | button | "Edit as a new message" | onClick |
| [NovaChat.tsx:327](../src/components/ai/NovaChat.tsx#L327) | button | {m.isError ? 'Retry' : 'Regenerate'} | onClick |
| [NovaChat.tsx:329](../src/components/ai/NovaChat.tsx#L329) | button | "Delete message" | onClick |
| [NovaChat.tsx:339](../src/components/ai/NovaChat.tsx#L339) | button | Save again | onClick |
| [NovaChat.tsx:340](../src/components/ai/NovaChat.tsx#L340) | select | "Event assistant" | onChange |
| [NovaChat.tsx:340](../src/components/ai/NovaChat.tsx#L340) | button | {q} | onClick |
| [NovaChat.tsx:341](../src/components/ai/NovaChat.tsx#L341) | select | "Ask about a saved article" | onChange |
| [NovaChat.tsx:345](../src/components/ai/NovaChat.tsx#L345) | form |  &lt;textarea ref={field} aria-label="Message Nova" rows={2} maxLength={10000} placeholder="Ask Nova or add a task…" val | onSubmit |
| [NovaChat.tsx:346](../src/components/ai/NovaChat.tsx#L346) | textarea | "Message Nova" | onChange |
| [NovaChat.tsx:350](../src/components/ai/NovaChat.tsx#L350) | button | "Stop" | onClick |
| [NovaChat.tsx:352](../src/components/ai/NovaChat.tsx#L352) | button | "Send" | Form submit |
