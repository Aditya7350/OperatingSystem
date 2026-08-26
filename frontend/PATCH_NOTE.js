// In EmployeeDashboard.jsx — find the AttendanceWidget line and update it:
// BEFORE:
// <AttendanceWidget />

// AFTER:
// <AttendanceWidget assignments={tasks} />

// The full updated section looks like this:
// ...
//   {/* Attendance */}
//   <AttendanceWidget assignments={tasks} />
//
//   {/* Stats */}
//   <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
// ...
