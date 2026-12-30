# Airtable CRM Schema

## Leads

| Field | Airtable type |
|---|---|
| id | Single line text / primary |
| name | Single line text |
| title | Single line text |
| company | Single line text |
| city | Single line text |
| linkedin_url | URL |
| ig_handle | Single line text |
| followers | Number |
| posts_per_week | Number |
| has_website | Checkbox |
| lead_score | Number (0-100) |
| status | Single select |
| touches | Number |
| last_touch_at | Date/time |
| next_action_at | Date/time |
| cal_event_id | Single line text |
| notes | Long text |

Status options: `new`, `checked`, `hot`, `draft`, `sent`, `replied-positive`,
`negative`, `do-not-contact`, `booked`.

## Runs

Fields: `agent`, `status`, `input_count`, `output_count`, `details`, `error`,
`started_at`, `completed_at`.

## Messages

Fields: `lead_id`, `channel`, `subject`, `body`, `direction`, `touch_number`,
`provider_message_id`, `created_at`.

## Calls

Fields: `lead_id`, `starts_at`, `ends_at`, `google_event_id`, `meet_link`,
`status`, `created_at`.
