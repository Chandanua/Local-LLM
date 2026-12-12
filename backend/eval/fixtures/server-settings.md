# Booking Server Settings

This document outlines the configuration parameters that govern the behavior of Harborlight Tours’ booking server. All values are immutable in production and should only be altered by the DevOps team after a formal change-management review. The settings are grouped into logical sections to aid troubleshooting, monitoring, and future scalability planning.

## Core Settings

The core settings establish the foundational runtime environment for the booking service. They include database connectivity, session handling, and general logging preferences.

- **DATABASE_URL** – The connection string that points the server to the PostgreSQL instance that stores all booking, customer, and itinerary data. The format follows the standard PostgreSQL URI pattern: `postgres://user:password@host:port/database`.  
- **SESSION_TTL_MINUTES** – The time-to-live for user sessions, expressed in minutes. A value of **45** ensures that a user’s session expires after 45 minutes of inactivity, striking a balance between convenience and security.  
- **LOG_LEVEL** – The default verbosity of the server logs. Set to **info** in production, this level records operational events without flooding the log stream with debug or trace data.  

These core settings are read at startup and cached in memory. Any change to `DATABASE_URL` requires a graceful restart to re-establish the connection pool.

## Payments

Payment processing is handled through an external gateway. The configuration below controls how the server interacts with that gateway and how long it waits for a response before timing out.

- **PAYMENT_GATEWAY_TIMEOUT_MS** – The maximum number of milliseconds the server will wait for a response from the payment gateway. A value of **8000** (8 seconds) is sufficient for the current gateway’s latency profile while preventing long-running requests from tying up worker threads.  

The gateway’s credentials and endpoint URLs are stored in a separate secrets vault and are not listed here. All payment requests are routed through a dedicated microservice that enforces the timeout setting above.

## Holds and Group Bookings

During the checkout flow, seats are temporarily reserved to prevent double booking. Group bookings are also limited to ensure fair access to popular tours.

- **BOOKING_HOLD_SECONDS** – Seats are held for **600** seconds (ten minutes) once a customer initiates checkout. This window allows the customer to complete payment without the risk of another user claiming the same seat.  
- **MAX_GROUP_SIZE** – The maximum number of seats that can be booked in a single transaction is **12**. This limit protects the system from large, potentially abusive booking requests and aligns with the physical capacity of our vessels.  

Both settings are enforced at the application layer. If a hold expires before payment is confirmed, the seats are released back into the pool and the user is notified via the UI.

## Backups

Data durability is critical for Harborlight Tours. The backup strategy is designed to preserve a full copy of the database daily while keeping the storage footprint manageable.

- **BACKUP_HOUR_UTC** – Backups are scheduled to run at **02:00 UTC** each day. This time aligns with the lowest traffic period, minimizing impact on the live system.  
- **Backup Retention** – The system keeps fourteen days of full backups. Older snapshots are automatically purged to free storage space.  

Backups are performed by a cron job that triggers a logical dump of the PostgreSQL database. The resulting archive is stored in an off-site object store with versioning enabled.

## Rate Limits

To protect the booking API from abuse and to ensure a consistent experience for all clients, rate limiting is applied per client IP address.

- **RATE_LIMIT_PER_MINUTE** – Each client is allowed a maximum of **120** requests per minute. Requests that exceed this threshold are throttled and receive a `429 Too Many Requests` response.  

The rate-limit counter is reset every minute. The value was chosen after analyzing typical traffic patterns and is expected to accommodate peak booking periods without causing unnecessary throttling.

## Health Checks

The booking service exposes a lightweight health-check endpoint that external monitoring tools can query to assess system health.

- **Health Check Path** – `/healthz`  
- **Degraded State** – If the database latency exceeds a predefined threshold, the health-check endpoint returns a `degraded` status. This condition indicates that the database is slow but still reachable, prompting operators to investigate performance issues.  

The health-check routine performs a simple `SELECT 1` against the database and measures the round-trip time. If the response time is above the threshold, the endpoint returns a JSON payload with a `status: degraded` field and an explanatory message. Otherwise, it returns `status: healthy`.

---

### Operational Notes

1. **Configuration Management** – All settings are stored in a central configuration service. The service injects the values into the application at runtime via environment variables.  
2. **Change Control** – Any modification to these parameters must be documented in the change log, approved by the system architect, and deployed through the CI/CD pipeline with a rollback plan.  
3. **Monitoring** – The metrics for session TTL, hold expirations, payment timeouts, backup success, rate-limit hits, and health-check status are exposed to the monitoring stack. Alerts are configured for abnormal patterns such as a sudden spike in degraded health-check responses or a backlog of held seats.  
4. **Security** – The `DATABASE_URL` and payment gateway credentials are encrypted at rest. Access to the configuration service is restricted to the deployment pipeline and the DevOps team.  

By adhering to these settings, Harborlight Tours ensures a reliable, secure, and user-friendly booking experience for all customers.
