# Company operating directory

Paperclip can display a company-owned operating model beside its live agents,
projects, tasks, routines and approvals. The directory is a read-only board
view. It does not assign seats, approve policies, grant agent permissions or
start work.

Set `PAPERCLIP_COMPANY_DIRECTORY_DIR` to a private server directory. For a
company with ID `<company-id>`, Paperclip reads `<company-id>.json` from that
directory when a signed-in board member opens **Company → Operating model**. The
API denies agents and users without access to that company. It rejects symlinks,
files larger than 4 MiB and payloads outside the shared contract. Browser
bundles contain the contract and page code, not the company data or configured
filesystem path.

The JSON contains `plan`, `catalog` and `guides`, with optional `adminUrl` and a
sanitized operational `summary`. Planned seats are distinct from live agents and
human assignments. The page labels uncovered planned seats as coverage gaps.
Agent mappings describe coordination support only and do not confer managerial
or approval authority.

Policy approval and staffed-seat status are shown only while
`summary.capturedAt` is less than 45 minutes old. Older or missing summaries
show every policy as draft and do not claim current staffing. Native Paperclip
links open the live agent, project, routine, task and approval surfaces without
creating or mutating records.
