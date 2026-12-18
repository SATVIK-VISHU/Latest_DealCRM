# Deal Workspace design system
Version 2.0 — authoritative visual and interaction specification

## 1. Philosophy
Design for daily sales operations. Prioritize finding, understanding and updating records. Use alignment, density and clear language to make the product feel precise. Apollo informs the workflow structure; Apple, Linear and Stripe inform restraint and hierarchy. Keep INK IT Solutions branding and an original visual identity.

## 2. Identity
Light only. Deep blue is the single interactive accent. Neutral blue-gray surfaces frame white working areas. Use semantic color for meaningful outcomes. Keep the supplied logo on white with its original aspect ratio.

## 3. Color tokens
All styles consume the following CSS custom properties. Feature styles must not introduce independent colors.

| Token | Value | Use |
|---|---|---|
| --primary | #205C85 | Primary action, links, current location |
| --primary-hover | #194B70 | Hovered primary action |
| --primary-active | #143B59 | Pressed primary action |
| --canvas | #F4F6F9 | Application background |
| --sidebar | #F8FAFC | Navigation rail |
| --surface | #FFFFFF | Working surfaces |
| --elevated | #FFFFFF | Menus and dialogs |
| --subtle | #F1F4F7 | Table headers and quiet controls |
| --border | #DCE3EB | Outlines |
| --divider | #E7ECF1 | Row separators |
| --text | #172739 | Titles and primary data |
| --secondary | #405469 | Secondary labels |
| --muted | #53677C | Supporting text |
| --selected | #E8F1FA | Selected navigation and tabs |
| --hover | #EDF2F7 | Hovered rows and controls |
| --focus | #176DA8 | Keyboard focus ring |
| --success | #17643D | Won and completed |
| --success-bg | #E6F3EB | Success status background |
| --warning | #80520A | Attention |
| --warning-bg | #FFF2D9 | Attention background |
| --error | #A42A35 | Errors and lost |
| --error-bg | #FBE8EA | Error background |
| --info | #205C85 | Informational status |
| --scrim | #17273955 | Modal backdrop |
| --shadow-color | #1727391A | Floating elevation |

## 4. Typography
Use the system sans stack with Inter when locally available. Body 14px/20px, weight 400. Page title 26px/34px, weight 650, tracking -0.035em. Section title 18px/26px, weight 600. Labels 13px/18px, weight 600. Supporting text 12px/16px, weight 500. Table text 13px/18px. KPI 28px/34px, weight 650. Use tabular numerals for money and dates.

## 5. Spacing and sizing
Use 4, 8, 12, 16, 20, 24, 32 and 48px. Desktop rail 232px, header 56px, content inset 24px increasing to 32px on wide screens. Standard controls 36px high, compact controls 32px. Touch targets at least 44px. Page sections separated by 24px.

## 6. Borders and elevation
Use 1px borders. Inputs and buttons 6px radius, panels 8px, dialogs 12px. Static sections have no shadow. Menus use 0 4px 16px var(--shadow-color). Drawers use 0 12px 40px var(--shadow-color). Reserve full rounding for avatars and semantic status.

## 7. Application shell
Persistent left navigation and sticky contextual header. Header contains location, search, notifications and account control. Content fills available width up to 1800px. Use a common page header with title on the left and one primary action on the right.

## 8. Navigation
Group workspace destinations above settings. Navigation rows are 36px high with 10px horizontal inset and 18px icons. Active rows use selected background and primary text. Workspace selector and profile occupy separate regions. On small screens show a dismissible navigation sheet.

## 9. Dashboard
Open pipeline and weighted pipeline lead the metric strip. Supporting metrics use smaller labels and the same baseline. Pipeline composition compares stage values using horizontal bars. Show recent updates and upcoming closures from actual records. Avoid invented trends and empty decorative widgets.

## 10. Page layout
Use 24px section gaps, 16px internal gaps. List pages lead with title, tabs and toolbar. Detail pages use a 280px properties rail and flexible activity region. Settings use compact lists with clear section titles. Preserve distinct layouts for different jobs.

## 11. Tables
Header 40px, rows 48px. Pad cells 12px horizontally. Use subtle separators and a lightly tinted header. Hover and selected rows use neutral and selected tokens. Financial values use tabular numerals. Keep search and sort next to the table. Scroll wide tables horizontally on narrow screens.

## 12. Forms
Stack labels above fields with 6px gap. Fields 36px high, 12px horizontal padding. Separate groups by 20px. Show errors directly below the affected field. Keep drafts on failure. Required fields carry an asterisk.

## 13. Buttons
Primary uses solid brand color with white text. Secondary uses surface and border. Quiet actions use transparent backgrounds. Hover and pressed states use tokens. Disabled controls remain legible and cannot submit. Icon-only actions have accessible names.

## 14. Dialogs and drawers
Drawers are 520px wide, full width on phones. Header and footer remain visible while content scrolls. Use a scrim and an explicit close button. Escape dismisses the top layer. Trap focus and restore it to the invoking control. Confirm destructive actions.

## 15. Menus
Anchor menus to their trigger, minimum width 200px, 4px inset. Rows are 34px high. Use separators between groups and clear keyboard focus. Dismiss on outside click or Escape.

## 16. Tabs
Use underline tabs for page sections, 24px gap and 40px height. Use segmented controls for equivalent views. Active segments use selected background. Expose current state to assistive technology.

## 17. Surfaces
Use flat white working surfaces. Group related information with space and dividers. Reserve bordered panels for distinct functional regions. Avoid nested cards.

## 18. Charts
Use primary for active series and neutral tracks. Label stages and values directly. Display units and accessible tabular equivalents. Compare values on a shared zero baseline. Never manufacture time series.

## 19. Feedback
Use geometry-matched loading placeholders. Empty states explain the missing content and offer a relevant action. Errors preserve input and offer retry where possible. Toasts appear at bottom right for 3 seconds.

## 20. Responsive layout
At 1024px reduce content inset to 16px. At 768px and below use a navigation sheet, 52px header and 12px inset. Stack detail regions and use two-column metric strips. Keep page overflow contained to tables and boards.

## 21. Accessibility
Target WCAG AA contrast. Provide visible 2px focus rings with 2px offset, semantic labels, keyboard access and text alongside status colors. Dialogs require accessible names and focus management. Announce errors and state changes.

## 22. Motion
Use 120ms hover transitions and 180ms drawer transitions with ease-out. Animate opacity and transform only. Respect reduced-motion preferences. Avoid delayed content entrances.

## 23. Consistency
Share tokens, icon sizing, controls and feedback patterns. Use 18px navigation icons and 16px dense icons. Keep action placement consistent. Preserve existing business behavior and real data.

## 24. Prohibited patterns
No decorative gradients, glass effects, rainbow palettes, oversized KPI cards, arbitrary badges, excessive shadows, giant headings, emoji icons, fabricated metrics or repeated nested panels. Never hide useful data for decoration.
