# Worker verification — migration note

`Worker.verificationStatus` (`pending` | `approved` | `rejected`, default
`pending`) was added in Phase 1. Only `approved` workers receive dispatch,
see available jobs, or can accept a job.

## Effect on existing workers (important)
Workers registered before this change have no `verificationStatus` field in
MongoDB. They are treated as **pending**:

- dispatch query requires `verificationStatus: "approved"`, so legacy workers
  stop receiving new job dispatches immediately after deploy;
- available-jobs returns an empty list with a "pending admin verification"
  message, and accept returns HTTP 403;
- the admin Worker Verification screen lists them under Pending (the API
  treats a missing field as pending), so an admin can approve them in bulk
  from the UI/API without a database migration script.

## Safe rollout
1. Deploy backend + admin UI together.
2. Admin opens **Worker Verification**, reviews existing workers, approves the
   genuine ones (this writes `verificationStatus: "approved"`).
3. Only then announce the change to workers; unapproved workers see the
   pending message instead of jobs.

Optional one-time backfill (only if the owner decides all current workers are
trusted — do NOT run blindly):

```js
// mongosh, after owner approval
db.workers.updateMany(
  { verificationStatus: { $exists: false } },
  { $set: { verificationStatus: "pending" } }
);
```

This backfill only makes the implicit state explicit; approval must still be
a deliberate admin action.
