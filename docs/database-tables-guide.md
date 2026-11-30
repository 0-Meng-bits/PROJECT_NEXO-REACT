# NEXO Connect — All 46 Database Tables, Connections & Importance

Every table in [COMPLETE_SCHEMA.sql](file:///c:/programming/captones/COMPLETE_SCHEMA.sql) connects back to two core anchor tables: **`accounts`** (users) and **`communities`** (circles).

```mermaid
flowchart TD
    ACC["accounts (Core User Identity)"]
    COM["communities (Circles)"]
    ACC --> AS["account_status (Verification, Bans, TP)"]
    ACC --> AD["account_details (Program, Year, Streaks, Photos)"]
    ACC --> UI["user_interests / connections / blocks / profile_photos"]
    ACC --> SH["user_purchases / user_profile_settings / point_transactions"]
    ACC --> MOD["reports / user_warnings / warning_appeals / user_flags / support_tickets"]
    ACC --> NOTIF["notifications / notification_mutes"]
    COM --> MEM["memberships (Ranks 0-3)"]
    COM --> CH["channels --> messages / task_items"]
    COM --> ANN["announcements --> comments / reactions / polls"]
    COM --> APP["applications --> questions --> submissions --> answers"]
    COM --> EV["campus_events / circle_reviews / circle_calls"]
```

---

## 1. User Identity, Profile & Social (8 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 1 | **`accounts`** | *(Root table; linked to Supabase `auth.users`)* | `login.js`, `signup.js`, `me.js`, `AdminDashboard.jsx` | **Foundation of the system.** Stores `id`, `ctu_id`, `full_name`, `email`, and `user_type` (`Student`/`Admin`). Every user-owned record in all other 45 tables references this. |
| 2 | **`account_status`** | `id` → `accounts(id)` (1-to-1) | `login.js`, `verify-student.js`, `admin-data.js`, `shop.js`, `moderation.js` | **Gatekeeper & reputation.** Tracks `is_verified`, `is_banned`, `suspended_until`, `warning_count`, and `trust_points`. Separates security/moderation state from profile UI data. |
| 3 | **`account_details`** | `id` → `accounts(id)` (1-to-1) | `Onboarding.jsx`, `ProfileModal.jsx`, `update-profile.js`, `upload.js`, `login.js` | **Academic & personal profile.** Stores `program`, `year_level`, `avatar_url`, `cover_url`, `id_photo_url`, `selfie_url`, `bio`, `gender`, `discoverable`, and login `streak_count`. |
| 4 | **`user_interests`** | `user_id` → `accounts(id)` | `Onboarding.jsx`, `ProfileModal.jsx`, `discover.js`, `update-profile.js` | **Powers interest matching.** Stores each user's interest tags in normalized rows (instead of a comma string) so **Aura Match** and **Discover People** can match peers accurately. |
| 5 | **`connections`** | `user_id`, `connected_user_id` → `accounts(id)` | `connections.js`, `DiscoverPeople.jsx`, `ProfileModal.jsx` | **Peer networking.** Tracks `pending`, `accepted`, and `declined` friend requests (enforcing a 7-day cooldown after decline). |
| 6 | **`blocks`** | `blocker_id`, `blocked_id` → `accounts(id)` | `connections.js`, `discover.js`, `ProfileModal.jsx`, `UserPortal.jsx` | **User safety.** Prevents blocked users from sending connection requests, removes existing connections, hides them from Discover, and prevents viewing each other's profiles. |
| 7 | **`profile_photos`** | `user_id` → `accounts(id)` | `ProfileModal.jsx` | **Profile gallery.** Stores up to 2 showcase photo slots (`slot`, `photo_url`, `is_public`) on a student's profile. |
| 8 | **`profile_photo_reactions`** | `photo_id` → `profile_photos(id)`, `user_id` → `accounts(id)` | `ProfileModal.jsx` | **Social engagement.** Records likes/hearts on a user's profile gallery photos without duplicating counters. |

---

## 2. Circles, Memberships & Channels (10 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 9 | **`communities`** | `creator_id` → `accounts(id)` | `communities.js`, `UserPortal.jsx`, `ManageGroupModal.jsx`, `AdminDashboard.jsx` | **Core Circle entity.** Stores circle name, category (`academic`/`project`/`hobby`/`social`), `status` (`pending`/`active`), `is_official`, `is_open`, cover/logo URLs. |
| 10 | **`community_interests`** | `community_id` → `communities(id)` | `communities.js`, `upload.js`, `Onboarding.jsx`, `UserPortal.jsx` | **Circle discovery.** Links circles to interest tags so students find matching groups in **Explore Circles** and **Onboarding Aura Match**. |
| 11 | **`memberships`** | `user_id` → `accounts(id)`, `community_id` → `communities(id)` | `memberships.js`, `ManageGroupModal.jsx`, `UserPortal.jsx`, `moderation.js` | **Access & hierarchy.** Tracks who belongs to which circle, their `status` (`pending`/`active`), `project_role`, and `rank_level` (`0`=Member, `1`=Mod, `2`=Co-Leader, `3`=Leader). Drives rank badges and permissions. |
| 12 | **`circle_requests`** | `creator_id`, `reviewed_by` → `accounts(id)` | `communities.js`, `circle-requests.js`, `CreateModal.jsx`, `AdminDashboard.jsx` | **Admin approval queue for new circles.** Prevents spam circles by holding requests as `pending` until an Admin approves or rejects with a note. |
| 13 | **`circle_request_invitees`** | `request_id` → `circle_requests(id)`, `user_id` → `accounts(id)` | `communities.js`, `circle-requests.js`, `CreateModal.jsx` | **Founding members list.** Remembers which connections were invited during circle creation so they receive pending memberships once the Admin approves. |
| 14 | **`circle_reviews`** | `community_id` → `communities(id)`, `reviewer_id` → `accounts(id)` | `CircleInfoCard.jsx`, `UserPortal.jsx` | **Circle quality & trust.** Stores 1–5 star ratings and feedback comments from members, shown on the Circle Info Card. |
| 15 | **`channels`** | `community_id` → `communities(id)`, `created_by` → `accounts(id)` | `UserPortal.jsx`, `circle-requests.js` | **Organized sub-spaces.** Separates `#announcements`, `#general`, `call`, and `task` board channels inside each circle. |
| 16 | **`messages`** | `sender_id` → `accounts(ctu_id)`, `community_id` → `communities(id)`, `channel_id` → `channels(id)`, `reply_to_id` → `messages(id)` | `UserPortal.jsx`, `messages.js`, `MessageItem.jsx`, `admin-data.js` | **Real-time messaging.** Stores Global Feed & Circle chat messages, media attachments (`media_url`, `media_size`, `media_duration`), edits, and reply chains (`reply_to_id`). |
| 17 | **`message_reactions`** | `message_id` → `messages(id)`, `sender_id` → `accounts(ctu_id)` | `UserPortal.jsx`, `MessageItem.jsx` | **Chat reactions.** Stores emoji reactions per message in real time. |
| 18 | **`message_reads`** | `message_id` → `messages(id)`, `reader_id` → `accounts(id)` | `UserPortal.jsx` | **Read receipts.** Tracks which users have read messages for unread indicators. |
| 19 | **`circle_calls`** | `community_id` → `communities(id)`, `started_by` → `accounts(id)` | `CallModal.jsx`, `call.js`, `UserPortal.jsx` | **Voice/Video call tracking.** Records active and ended LiveKit call rooms (`room_name`, `status`) so members know when a circle call is live. |
| 20 | **`task_items`** | `channel_id` → `channels(id)`, `assigned_to`, `created_by` → `accounts(id)` | `TaskBoard.jsx` | **Project Circle collaboration.** Powers the Kanban/task board inside project circles (`status`, `priority`, `due_date`, `assigned_to`). |

---

## 3. Campus Feed, Polls, Events & Notifications (10 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 21 | **`announcements`** | `author_id` → `accounts(id)`, `community_id` → `communities(id)`, `cross_posted_from` → `announcements(id)` | `UserPortal.jsx`, `AnnouncementCard.jsx`, `admin-data.js` | **Central content feed.** Stores Home Feed threads, Bulletin posts, Polls, Events, and Circle announcements (`post_type`, `pinned`, `anonymous`, `visibility`). |
| 22 | **`post_comments`** | `announcement_id` → `announcements(id)`, `author_id` → `accounts(id)`, `parent_id` → `post_comments(id)` | `CommentTree.jsx`, `UserPortal.jsx` | **Threaded discussions.** Supports nested replies (`parent_id`) and marking a helpful comment as a solution (`solution_comment_id` on `announcements`). |
| 23 | **`comment_hearts`** | `comment_id` → `post_comments(id)`, `user_id` → `accounts(id)` | `CommentTree.jsx` | **Comment likes.** Tracks who hearted each comment. |
| 24 | **`post_reactions`** | `announcement_id` → `announcements(id)`, `user_id` → `accounts(id)` | `AnnouncementCard.jsx`, `UserPortal.jsx` | **Post likes/reactions.** Stores user reactions on feed posts and bulletins. |
| 25 | **`poll_options`** | `announcement_id` → `announcements(id)` | `UserPortal.jsx`, `close-poll.js` | **Poll choices.** Stores the selectable options and display order for poll posts. |
| 26 | **`poll_votes`** | `announcement_id` → `announcements(id)`, `option_id` → `poll_options(id)`, `voter_id` → `accounts(id)` | `UserPortal.jsx`, `close-poll.js` | **Poll voting.** Records each student's vote and lets `close-poll.js` calculate the winning option. |
| 27 | **`campus_events`** | `poster_id` → `accounts(id)`, `community_id` → `communities(id)` | `EventCard.jsx`, `admin-data.js`, `close-poll.js`, `UserPortal.jsx` | **Campus & Circle Calendar.** Stores official campus events and circle events (`event_date`, `event_end_date`, `event_time`, `location`). |
| 28 | **`announcement_events`** | `announcement_id` → `announcements(id)`, `closed_by` → `accounts(id)`, `generated_event_id` → `campus_events(id)` | `close-poll.js`, `PollEventMetadataForm.jsx`, `PollClosureButton.jsx` | **Links Polls/Posts to Events.** Stores event metadata attached to a poll and tracks when the poll closed and generated a `campus_events` entry. |
| 29 | **`notifications`** | `user_id` → `accounts(id)`, `link_comm_id` → `communities(id)` | `_notifications.js`, `UserPortal.jsx`, all API write endpoints | **Real-time bell alerts.** Delivers verification, circle invite, audition, warning, and campus bulletin alerts (with `group_key` / `group_count` to prevent spam). |
| 30 | **`notification_mutes`** | `user_id` → `accounts(id)` | `_notifications.js`, `UserPortal.jsx` | **User alert preferences.** Lets users mute `Connections`, `Circles`, or `Campus` notifications. |

---

## 4. Two-Stage Audition & Application System (5 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 31 | **`applications`** | `community_id` → `communities(id)`, `created_by` → `accounts(id)` | `ApplicationSystem.jsx`, `ManageGroupModal.jsx` | **Audition/Application form header.** Defines title, description, `is_open`, `post_to_feed`, and `deadline`. |
| 32 | **`application_questions`** | `application_id` → `applications(id)` | `ApplicationSystem.jsx`, `ApplicationDetailModal.jsx` | **Custom screening questions.** Stores each form's ordered questions (`essay`, `multiple_choice`, `file`, etc.). |
| 33 | **`application_question_options`** | `question_id` → `application_questions(id)` | `ApplicationSystem.jsx` | **Multiple-choice choices.** Stores options for dropdown/choice questions in audition forms. |
| 34 | **`application_submissions`** | `application_id` → `applications(id)`, `applicant_id` → `accounts(id)` | `ApplicationSystem.jsx`, `ApplicationDetailModal.jsx`, `admin-data.js` | **2-Stage review tracker.** Tracks `status` (`pending`/`accepted`/`rejected`), `feedback`, `phase2_details`, and `phase2_result`. |
| 35 | **`application_answers`** | `submission_id` → `application_submissions(id)`, `question_id` → `application_questions(id)` | `ApplicationSystem.jsx`, `ApplicationDetailModal.jsx` | **Applicant responses.** Stores each student's answer or uploaded file URL per question. |

---

## 5. Moderation, Safety, Deletion & Support (7 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 36 | **`user_warnings`** | `user_id`, `admin_id`, `reviewed_by` → `accounts(id)`, `community_id` → `communities(id)` | `admin-data.js`, `moderation.js`, `ModerationModals.jsx` | **Accountability log.** Records every formal warning or auto-ban issued to a user, its reason, severity, and TP deducted. |
| 37 | **`warning_appeals`** | `warning_id` → `user_warnings(id)`, `user_id`, `reviewed_by` → `accounts(id)` | `moderation.js`, `ModerationModals.jsx`, `AdminDashboard.jsx` | **Due process.** Allows students to contest unfair warnings (`pending`/`approved`/`denied`) and restore deducted Trust Points. |
| 38 | **`user_flags`** | `flagged_user_id`, `flagger_id`, `reviewed_by` → `accounts(id)`, `community_id` → `communities(id)` | `moderation.js`, `AdminDashboard.jsx`, `ManageGroupModal.jsx` | **Circle-level escalation.** Lets Circle Leaders flag misbehaving members for Admin review (with 24-hour anti-spam check). |
| 39 | **`reports`** | `reporter_id`, `reported_user_id`, `reviewed_by` → `accounts(id)` | `ReportModal.jsx`, `AdminDashboard.jsx`, `admin-data.js` | **Content & user reporting.** Stores user-submitted reports and auto-flagged profanity detections (`content_type`, `content_id`, `content_preview`). |
| 40 | **`support_tickets`** | `user_id` → `accounts(id)` | `HelpModal.jsx`, `AdminDashboard.jsx`, `admin-data.js` | **Helpdesk & deletion appeals.** Lets students contact Admins for bugs, account issues, circle rejections, or deletion appeals. |
| 41 | **`account_deletion_warnings`** | `account_id`, `flagged_by` → `accounts(id)` | `delete.js`, `login.js`, `admin-data.js`, `AdminDashboard.jsx` | **7-day safety buffer.** Holds accounts flagged for deletion for 7 days (`deadline`, `status`) so users can appeal before permanent deletion. |
| 42 | **`community_deletion_warnings`** | `community_id` → `communities(id)`, `flagged_by` → `accounts(id)` | `delete.js`, `communities.js`, `AdminDashboard.jsx` | **7-day safety buffer for circles.** Gives Circle Leaders 7 days to appeal before a flagged circle is permanently deleted. |

---

## 6. Trust Points Economy & Profile Shop (4 Tables)

| # | Table | Connects To (FKs) | Where Used in System | Why It's Important |
|---|---|---|---|---|
| 43 | **`point_transactions`** | `user_id`, `from_user_id` → `accounts(id)`, `community_id` → `communities(id)` | `login.js`, `verify-student.js`, `moderation.js`, `shop.js`, `admin-data.js`, `ProfileModal.jsx` | **Audit ledger for Trust Points.** Logs every `+` and `-` TP change (`welcome_bonus`, `daily_recovery`, `appreciation`, `warning`, `shop_purchase`) so users can view their full TP history. |
| 44 | **`shop_items`** | *(Catalog table)* | `shop.js`, `ProfileShop.jsx` | **Cosmetic catalog.** Defines purchasable themes, badges, backgrounds, name colors, avatar borders, companions, and music with `price` and `css_data`. |
| 45 | **`user_purchases`** | `user_id` → `accounts(id)`, `item_id` → `shop_items(id)` | `shop.js`, `ProfileShop.jsx` | **Ownership inventory.** Proves which items a user bought so they can't equip unowned items or buy duplicates. |
| 46 | **`user_profile_settings`** | `user_id` → `accounts(id)`, `active_*` → `shop_items(id)` | `shop.js`, `ProfileShop.jsx`, `ProfileModal.jsx`, `ThemePicker.jsx` | **Equipped cosmetics.** Stores which theme, badge, background, name color, border, companion, and music the user currently has active. |

---

## Quick 30-Second Pitch for Panelists

> *"Our database has 46 normalized PostgreSQL tables anchored around **`accounts`** and **`communities`**. We separated user identity (`accounts`), security/trust state (`account_status`), and profile metadata (`account_details`) to enforce 3NF normalization, reduce Disk I/O, and keep sensitive moderation fields isolated. Every major workflow—verification, circles, 2-stage auditions, real-time chat, Trust Points, and 7-day deletion appeals—has dedicated relational tables with foreign-key cascading so there are no orphaned records."*
