# Chat translation owner

The [HUD manifest](../../panorama/scripts/manifests/ql_chat_translate/manifest.js)
is an existing account-restricted experiment. It has no public persisted toggle.
The existing native-party account probe and owner latch determine access;
unresolved account evidence remains pending, with slower retries after the
startup window. Only a confirmed non-owner stops managed polling. The repaired
latch from main ignores obsolete timeout-based denials. Disable releases owned
images and discovery state while preserving the current latch.
The shared account probe selects CitadelPartyContainer directly from the current
HUD before inspecting its party subtree; it never searches gameplay for that host.

Discovery follows the verified top-bar `Messages` and bottom-chat `ChatMessages`
containers with bounded fallback scans. Native `MessageText` and `.Text > Label`
sources use the read-only `QOL.core.chatMessages.findLabel` helper loaded in the
HUD context; enabling image embedding is not a dependency.
Private per-message records retain source identity, text, image and successful
write signatures. Replaced, reparented and recycled messages retire owned images;
failed creation/style/request writes remain retryable. Cache bounds and the
existing byte/character sizing policy are retained.

The optional [localhost helper](../../tools/local_chat_translation/README.md)
keeps its existing endpoint, source/target language and layout/style parameters.
`SetImage` acceptance does not establish successful image loading, and a generic
image-loaded callback has not been verified for this Panorama build. The owner
therefore displays translation images beside readable native text and does not
write native text or visibility. A missing helper cannot erase the message.

`tests/chat_translation_owner.test.js` exercises production account gating, late
binding, both native layouts, living replacement, bounded cache, malformed input,
partial writes and shutdown. Maintainer compilation/repacking and client checks
must establish actual native chat composition and localhost image loading with
the helper available and unavailable.

## Independent chat consumers

`ql_chat_images` accepts whole-message HTTPS direct raster image links from
Postimages on the exact host `i.postimg.cc`. It requests the image directly
because wsrv.nl blocks this host. Once Panorama accepts the image request, the
image takes the source label's place in the chat bubble.
It shares only the native label selector with translation. Private channels follow both
native top-bar teams and bottom chat, bound their message records and retry
late labels or partial writes. Replacement, recycled text, disable and cache
eviction remove owned images and restore source label visibility. No factory
publishes lifetime closures or caches through the shared namespace or `State`.
The native URL remains visible when dispatch fails synchronously. Panorama
does not expose a verified completion signal for these image requests. Verify
proxy loading and bubble layout in the client.

`ql_chat_geometry` is the sole native chat geometry/visibility writer. It
remains alive while chat is hidden, applies accepted settings immediately,
follows living replacement and retries partial writes. Returning to default
or disabling releases only properties it attempted to own, resetting resolved
offsets before clearing overrides. It uses the shared native-style owner for
native readback invalidation, component/composite coordinate cleanup and rejected
retirement after disable. Loading roots and stopped hooks cannot apply geometry.
Native animation and input remain engine-owned.
Image/translation disable does not reset this independent geometry. Core no
longer carries a second chat writer or the old chat-style aliases/caches.

`tests/chat_image_geometry_owners.test.js` covers the production owners and their
shared selector, matching, both teams, current bottom layout, bounded cleanup,
partial writes, native defaults, independent geometry and living HUD replacement.
