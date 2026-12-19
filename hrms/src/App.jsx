import { Routes, Route, Navigate } from 'react-router-dom'
import Login from './pages/auth/Login'
import ForgotPassword from './pages/auth/ForgotPassword'
import ResetPassword from './pages/auth/ResetPassword'
import AdminDashboard from './pages/dashboards/AdminDashboard'

import UserDashboard from './pages/dashboards/UserDashboard'
import UserLayout from './components/layout/UserLayout'
import EmployeeDashboard from './pages/dashboards/EmployeeDashboard'
import MyAttendance from './pages/employee/MyAttendance'
import MyLeave from './pages/employee/MyLeave'
import MySalarySlips from './pages/employee/MySalarySlips'
import EmployeeTaxDeclaration from './pages/employee/EmployeeTaxDeclaration'
import MyAdvancesLoans from './pages/employee/MyAdvancesLoans'
import EmployeeNotifications from './pages/employee/EmployeeNotifications'
import MyAssetsUniform from './pages/employee/MyAssetsUniform'
import MyRequests from './pages/employee/MyRequests'
import EmployeeRequestCategory from './pages/employee/EmployeeRequestCategory'
import MyOvertime from './pages/employee/MyOvertime'
import MyReimbursements from './pages/employee/MyReimbursements'
import MyLetters from './pages/employee/MyLetters'
import MyDocuments from './pages/employee/MyDocuments'
import EmployeeLayout from './components/layout/EmployeeLayout'
import ClientLayout from './components/layout/ClientLayout'
import ClientDashboard from './pages/dashboards/ClientDashboard'
import ClientEmployees from './pages/client/ClientEmployees'
import ClientAttendance from './pages/client/ClientAttendance'
import ClientBilling from './pages/client/ClientBilling'
import ClientReports from './pages/client/ClientReports'
import ClientNotifications from './pages/client/ClientNotifications'
import ClientProfile from './pages/client/ClientProfile'
import Companies from './pages/admin/Companies'
import AllCompanies from './pages/admin/AllCompanies'
import AddClient from './pages/admin/AddClient'
import EditClient from './pages/admin/EditClient'
import ClientBillingAdmin from './pages/admin/ClientBillingAdmin'
import Employees from './pages/admin/Employees'
import AddEmployee from './pages/admin/AddEmployee'
import EmployeeTransfer from './pages/admin/EmployeeTransfer'
import EmployeeDetails from './pages/admin/EmployeeDetails'
import EditEmployee from './pages/admin/EditEmployee'
import Masters from './pages/admin/Masters'
import Attendance from './pages/admin/Attendance'
import BiometricAttendance from './pages/admin/BiometricAttendance'
import DailyPunches from './pages/admin/DailyPunches'
import CorrectionRequestsPage from './pages/admin/CorrectionRequestsPage'
import Leave from './pages/admin/Leave'
import StaffOnLeave from './pages/admin/StaffOnLeave'
import Overtime from './pages/admin/Overtime'
import ShiftManagement from './pages/admin/ShiftManagement'
import Inventory from './pages/admin/Inventory'
import LoanManagement from './pages/admin/LoanManagement'
import PayrollManagement from './pages/admin/PayrollManagement'
import Reports from './pages/admin/Reports'
import Notifications from './pages/admin/Notifications'
import RolePermissions from './pages/admin/RolePermissions'
import AdminUserManagement from './pages/admin/AdminUserManagement'
import CompanySetup from './pages/admin/CompanySetup'
import WorkLocations from './pages/admin/WorkLocations'
import PayrollSetup from './pages/admin/PayrollSetup'
import StatutorySetup from './pages/admin/StatutorySetup'
import Preferences from './pages/admin/Preferences'
import Templates from './pages/admin/Templates'
import DocumentCompliance from './pages/admin/DocumentCompliance'
import Reimbursements from './pages/admin/Reimbursements'
import LetterManagement from './pages/admin/LetterManagement'
import Recruitment from './pages/admin/Recruitment'
import AddCandidate from './pages/admin/AddCandidate'
import CandidateDetails from './pages/admin/CandidateDetails'
import Onboarding from './pages/admin/Onboarding'
import AddOnboarding from './pages/admin/AddOnboarding'
import OnboardingDetails from './pages/admin/OnboardingDetails'
import EditOnboarding from './pages/admin/EditOnboarding'
import FnFInitiatePage from './pages/admin/FnFInitiatePage'
import PendingExitsPage from './pages/admin/PendingExitsPage'
import FinalizedExitsPage from './pages/admin/FinalizedExitsPage'
import IncomeTaxManagement from './pages/admin/IncomeTaxManagement'
import Greetings from './pages/admin/Greetings'
import UpcomingEventsPage from './pages/admin/UpcomingEventsPage'
import CandidateSelfOnboard from './pages/public/CandidateSelfOnboard'
import HRRequests from './pages/admin/HRRequests'
import HRRequestCategory from './pages/admin/HRRequestCategory'
import AdminRoute from './components/common/AdminRoute'
import UserRoute from './components/common/UserRoute'
import ModulePermissionRoute from './components/common/ModulePermissionRoute'

function EmployeePanelPlaceholder({ title }) {
  return (
    <section style={{ padding: '24px 20px' }}>
      <p style={{ color: 'var(--text-muted)', fontSize: '11px', fontWeight: 700, letterSpacing: '0.08em', margin: '0 0 8px', textTransform: 'uppercase' }}>
        Employee Panel
      </p>
      <h1 style={{ margin: 0 }}>{title}</h1>
      <p style={{ marginTop: '8px' }}>This employee self-service section is ready for its dedicated workflow.</p>
    </section>
  )
}

function App() {
  return (
    <Routes>
      {/* Default redirect */}
      <Route path="/" element={<Navigate to="/login" replace />} />

      {/* Candidate Digital Self-Onboarding Public Route */}
      <Route path="/onboard/:id" element={<CandidateSelfOnboard />} />

      {/* Auth Routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />


      {/* Admin Dashboard / Modules Routes with strict AdminRoute guard */}
      <Route path="/admin/dashboard" element={<AdminRoute><AdminDashboard /></AdminRoute>} />

      {/* Recruitment & Interview Walk-in Routes */}
      <Route path="/admin/recruitment" element={<AdminRoute><Recruitment /></AdminRoute>} />
      <Route path="/admin/recruitment/add" element={<AdminRoute><AddCandidate /></AdminRoute>} />
      <Route path="/admin/recruitment/:id" element={<AdminRoute><CandidateDetails /></AdminRoute>} />
      <Route path="/admin/recruitment/:id/edit" element={<AdminRoute><AddCandidate /></AdminRoute>} />

      {/* Workforce Onboarding Pipeline Routes */}
      <Route path="/admin/onboarding" element={<AdminRoute><Onboarding /></AdminRoute>} />
      <Route path="/admin/onboarding/add" element={<AdminRoute><AddOnboarding /></AdminRoute>} />
      <Route path="/admin/onboarding/:id" element={<AdminRoute><OnboardingDetails /></AdminRoute>} />
      <Route path="/admin/onboarding/:id/edit" element={<AdminRoute><AddOnboarding /></AdminRoute>} />

      <Route path="/admin/clients" element={<AdminRoute><Companies /></AdminRoute>} />
      <Route path="/admin/clients/add" element={<AdminRoute><AddClient /></AdminRoute>} />
      <Route path="/admin/clients/billing" element={<AdminRoute><ClientBillingAdmin /></AdminRoute>} />
      <Route path="/admin/clients/:id" element={<AdminRoute><EditClient /></AdminRoute>} />
      <Route path="/admin/clients/:id/edit" element={<AdminRoute><EditClient /></AdminRoute>} />
      <Route path="/admin/companies" element={<AdminRoute><Companies /></AdminRoute>} />
      <Route path="/admin/companies/add" element={<AdminRoute><AddClient /></AdminRoute>} />
      <Route path="/admin/companies/billing" element={<AdminRoute><ClientBillingAdmin /></AdminRoute>} />
      <Route path="/admin/companies/:id" element={<AdminRoute><EditClient /></AdminRoute>} />
      <Route path="/admin/companies/:id/edit" element={<AdminRoute><EditClient /></AdminRoute>} />

      <Route path="/admin/employees" element={<AdminRoute><Employees /></AdminRoute>} />
      <Route path="/admin/employees/add" element={<AdminRoute><AddEmployee /></AdminRoute>} />
      <Route path="/admin/employees/transfer" element={<AdminRoute><EmployeeTransfer /></AdminRoute>} />
      <Route path="/admin/employees/:id" element={<AdminRoute><EditEmployee /></AdminRoute>} />
      <Route path="/admin/employees/:id/edit" element={<AdminRoute><EditEmployee /></AdminRoute>} />

      <Route path="/admin/hr-management" element={<Navigate to="/admin/hr-management/requests" replace />} />
      <Route path="/admin/hr-management/requests" element={<AdminRoute><HRRequests /></AdminRoute>} />
      <Route path="/admin/hr-management/requests/:categoryId" element={<AdminRoute><HRRequestCategory /></AdminRoute>} />
      <Route path="/admin/hr-management/transfer" element={<AdminRoute><EmployeeTransfer /></AdminRoute>} />
      <Route path="/admin/hr-management/greetings" element={<AdminRoute><Greetings /></AdminRoute>} />
      <Route path="/admin/hr-management/announcements" element={<Navigate to="/admin/notifications?tab=announcements" replace />} />
      <Route path="/admin/announcements" element={<Navigate to="/admin/notifications?tab=announcements" replace />} />
      <Route path="/admin/hr-management/notifications" element={<AdminRoute><Notifications /></AdminRoute>} />
      <Route path="/admin/hr-management/letter-management" element={<AdminRoute><LetterManagement /></AdminRoute>} />
      <Route path="/admin/hr-management/letters" element={<AdminRoute><LetterManagement /></AdminRoute>} />

      <Route path="/admin/masters" element={<AdminRoute><Masters /></AdminRoute>} />
      <Route path="/admin/attendance" element={<AdminRoute><Attendance /></AdminRoute>} />
      <Route path="/admin/biometric-attendance" element={<AdminRoute><BiometricAttendance /></AdminRoute>} />
      <Route path="/admin/daily-punches" element={<AdminRoute><DailyPunches /></AdminRoute>} />
      <Route path="/admin/correction-requests" element={<AdminRoute><CorrectionRequestsPage /></AdminRoute>} />
      <Route path="/admin/leave" element={<AdminRoute><Leave /></AdminRoute>} />
      <Route path="/admin/leave/on-leave" element={<AdminRoute><StaffOnLeave /></AdminRoute>} />
      <Route path="/admin/letter-management" element={<AdminRoute><LetterManagement /></AdminRoute>} />
      <Route path="/admin/letters" element={<AdminRoute><LetterManagement /></AdminRoute>} />
      <Route path="/admin/overtime" element={<AdminRoute><Overtime /></AdminRoute>} />
      <Route path="/admin/shifts" element={<AdminRoute><ShiftManagement /></AdminRoute>} />
      <Route path="/admin/inventory" element={<AdminRoute><Inventory /></AdminRoute>} />
      <Route path="/admin/loans" element={<AdminRoute><LoanManagement /></AdminRoute>} />
      <Route path="/admin/reimbursements" element={<AdminRoute><Reimbursements /></AdminRoute>} />
      <Route path="/admin/payroll" element={<AdminRoute><PayrollManagement /></AdminRoute>} />
      <Route path="/admin/payroll/separation-initiate" element={<AdminRoute><FnFInitiatePage /></AdminRoute>} />
      <Route path="/admin/payroll/fnf-initiate" element={<AdminRoute><FnFInitiatePage /></AdminRoute>} />
      <Route path="/admin/payroll/fnf/initiate" element={<AdminRoute><FnFInitiatePage /></AdminRoute>} />
      <Route path="/admin/payroll/pending-exits" element={<AdminRoute><PendingExitsPage /></AdminRoute>} />
      <Route path="/admin/payroll/finalized-exits" element={<AdminRoute><FinalizedExitsPage /></AdminRoute>} />
      <Route path="/admin/income-tax" element={<AdminRoute><IncomeTaxManagement /></AdminRoute>} />
      <Route path="/admin/reports" element={<AdminRoute><Reports /></AdminRoute>} />
      <Route path="/admin/greetings" element={<AdminRoute><Greetings /></AdminRoute>} />
      <Route path="/admin/upcoming-events" element={<AdminRoute><UpcomingEventsPage /></AdminRoute>} />
      <Route path="/admin/notifications" element={<AdminRoute><Notifications /></AdminRoute>} />
      <Route path="/admin/roles-permissions" element={<AdminRoute><RolePermissions /></AdminRoute>} />
      <Route path="/admin/users" element={<AdminRoute><AdminUserManagement /></AdminRoute>} />
      <Route path="/admin/all-companies" element={<AdminRoute><AllCompanies /></AdminRoute>} />
      <Route path="/admin/all-company" element={<Navigate to="/admin/all-companies" replace />} />
      <Route path="/admin/company-setup" element={<AdminRoute><CompanySetup /></AdminRoute>} />
      <Route path="/admin/work-locations" element={<AdminRoute><WorkLocations /></AdminRoute>} />
      <Route path="/admin/payroll-setup" element={<AdminRoute><PayrollSetup /></AdminRoute>} />
      <Route path="/admin/statutory-setup" element={<AdminRoute><StatutorySetup /></AdminRoute>} />
      <Route path="/admin/settings/statutory" element={<AdminRoute><StatutorySetup /></AdminRoute>} />
      <Route path="/admin/preferences" element={<AdminRoute><Preferences /></AdminRoute>} />
      <Route path="/admin/settings/preferences" element={<AdminRoute><Preferences /></AdminRoute>} />
      <Route path="/admin/templates" element={<AdminRoute><Templates /></AdminRoute>} />
      <Route path="/admin/settings/templates" element={<AdminRoute><Templates /></AdminRoute>} />
      <Route path="/admin/document-compliance" element={<AdminRoute><DocumentCompliance /></AdminRoute>} />
      <Route path="/admin/settings/document-compliance" element={<AdminRoute><DocumentCompliance /></AdminRoute>} />

      {/* Role-Based User Panel Routes (100% Dynamic & Permission-Protected) */}
      <Route path="/user" element={<UserRoute><UserLayout /></UserRoute>}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<UserDashboard />} />

        {/* Talent Acquisition / Workforce Modules */}
        <Route path="recruitment" element={<ModulePermissionRoute moduleKey="recruitment" moduleTitle="Recruitment"><Recruitment /></ModulePermissionRoute>} />
        <Route path="recruitment/add" element={<ModulePermissionRoute moduleKey="recruitment" actionKey="add" moduleTitle="Add New Candidate"><AddCandidate /></ModulePermissionRoute>} />
        <Route path="recruitment/:id" element={<ModulePermissionRoute moduleKey="recruitment" moduleTitle="Candidate Details"><CandidateDetails /></ModulePermissionRoute>} />
        <Route path="recruitment/:id/edit" element={<ModulePermissionRoute moduleKey="recruitment" actionKey="edit" moduleTitle="Edit Candidate"><AddCandidate /></ModulePermissionRoute>} />
        <Route path="onboarding" element={<ModulePermissionRoute moduleKey="onboarding" moduleTitle="Onboarding Pipeline"><Onboarding /></ModulePermissionRoute>} />
        <Route path="onboarding/add" element={<ModulePermissionRoute moduleKey="onboarding" actionKey="add" moduleTitle="New Onboard"><AddOnboarding /></ModulePermissionRoute>} />
        <Route path="onboarding/:id" element={<ModulePermissionRoute moduleKey="onboarding" moduleTitle="Onboarding Details"><OnboardingDetails /></ModulePermissionRoute>} />
        <Route path="onboarding/:id/edit" element={<ModulePermissionRoute moduleKey="onboarding" actionKey="edit" moduleTitle="Edit Onboarding"><AddOnboarding /></ModulePermissionRoute>} />

        <Route path="clients" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Clients"><Companies /></ModulePermissionRoute>} />
        <Route path="clients/add" element={<ModulePermissionRoute moduleKey="clients" actionKey="add" moduleTitle="Add Client"><AddClient /></ModulePermissionRoute>} />
        <Route path="clients/billing" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Client Billing"><ClientBillingAdmin /></ModulePermissionRoute>} />
        <Route path="clients/:id" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Edit Client"><EditClient /></ModulePermissionRoute>} />
        <Route path="clients/:id/edit" element={<ModulePermissionRoute moduleKey="clients" actionKey="edit" moduleTitle="Edit Client"><EditClient /></ModulePermissionRoute>} />
        <Route path="companies" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Clients"><Companies /></ModulePermissionRoute>} />
        <Route path="companies/add" element={<ModulePermissionRoute moduleKey="clients" actionKey="add" moduleTitle="Add Client"><AddClient /></ModulePermissionRoute>} />
        <Route path="companies/billing" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Client Billing"><ClientBillingAdmin /></ModulePermissionRoute>} />
        <Route path="companies/:id" element={<ModulePermissionRoute moduleKey="clients" moduleTitle="Edit Client"><EditClient /></ModulePermissionRoute>} />
        <Route path="companies/:id/edit" element={<ModulePermissionRoute moduleKey="clients" actionKey="edit" moduleTitle="Edit Client"><EditClient /></ModulePermissionRoute>} />
        <Route path="employees" element={<ModulePermissionRoute moduleKey="employees" moduleTitle="Employees"><Employees /></ModulePermissionRoute>} />
        <Route path="employees/add" element={<ModulePermissionRoute moduleKey="employees" actionKey="add" moduleTitle="Add Employee"><AddEmployee /></ModulePermissionRoute>} />
        <Route path="employees/transfer" element={<ModulePermissionRoute moduleKey="employees" moduleTitle="Employee Transfer"><EmployeeTransfer /></ModulePermissionRoute>} />
        <Route path="employees/:id" element={<ModulePermissionRoute moduleKey="employees" moduleTitle="Employees"><EditEmployee /></ModulePermissionRoute>} />
        <Route path="employees/:id/edit" element={<ModulePermissionRoute moduleKey="employees" actionKey="edit" moduleTitle="Employees"><EditEmployee /></ModulePermissionRoute>} />
        <Route path="hr-management" element={<Navigate to="/user/hr-management/requests" replace />} />
        <Route path="hr-management/requests" element={<ModulePermissionRoute moduleKey="hr_management" moduleTitle="HR Requests"><HRRequests /></ModulePermissionRoute>} />
        <Route path="hr-management/requests/:categoryId" element={<ModulePermissionRoute moduleKey="hr_management" moduleTitle="HR Requests"><HRRequestCategory /></ModulePermissionRoute>} />
        <Route path="hr-management/transfer" element={<ModulePermissionRoute moduleKey="employees" moduleTitle="Employee Transfer"><EmployeeTransfer /></ModulePermissionRoute>} />
        <Route path="hr-management/greetings" element={<ModulePermissionRoute moduleKey="hr_management" moduleTitle="Greetings"><Greetings /></ModulePermissionRoute>} />
        <Route path="hr-management/announcements" element={<Navigate to="/user/notifications?tab=announcements" replace />} />
        <Route path="announcements" element={<Navigate to="/user/notifications?tab=announcements" replace />} />
        <Route path="hr-management/notifications" element={<ModulePermissionRoute moduleKey="notifications" moduleTitle="Notifications"><Notifications /></ModulePermissionRoute>} />
        <Route path="hr-management/letter-management" element={<ModulePermissionRoute moduleKey="letter_management" moduleTitle="Letter Management"><LetterManagement /></ModulePermissionRoute>} />
        <Route path="hr-management/letters" element={<ModulePermissionRoute moduleKey="letter_management" moduleTitle="Letter Management"><LetterManagement /></ModulePermissionRoute>} />
        <Route path="letter-management" element={<ModulePermissionRoute moduleKey="letter_management" moduleTitle="Letter Management"><LetterManagement /></ModulePermissionRoute>} />
        <Route path="letters" element={<ModulePermissionRoute moduleKey="letter_management" moduleTitle="Letter Management"><LetterManagement /></ModulePermissionRoute>} />
        <Route path="attendance" element={<ModulePermissionRoute moduleKey="attendance" moduleTitle="Attendance"><Attendance /></ModulePermissionRoute>} />
        <Route path="biometric-attendance" element={<ModulePermissionRoute moduleKey="attendance" moduleTitle="Biometric Attendance"><BiometricAttendance /></ModulePermissionRoute>} />
        <Route path="daily-punches" element={<ModulePermissionRoute moduleKey="attendance" moduleTitle="Daily Punches"><DailyPunches /></ModulePermissionRoute>} />
        <Route path="correction-requests" element={<ModulePermissionRoute moduleKey="attendance" moduleTitle="Correction Requests"><CorrectionRequestsPage /></ModulePermissionRoute>} />
        <Route path="shifts" element={<ModulePermissionRoute moduleKey="shifts" moduleTitle="Shift Management"><ShiftManagement /></ModulePermissionRoute>} />

        {/* Payroll Modules */}
        <Route path="payroll" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Payroll"><PayrollManagement /></ModulePermissionRoute>} />
        <Route path="payroll/separation-initiate" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Initiate Separation Settlement"><FnFInitiatePage /></ModulePermissionRoute>} />
        <Route path="payroll/fnf-initiate" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Initiate Separation Settlement"><FnFInitiatePage /></ModulePermissionRoute>} />
        <Route path="payroll/fnf/initiate" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Initiate Separation Settlement"><FnFInitiatePage /></ModulePermissionRoute>} />
        <Route path="payroll/pending-exits" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Pending Exits"><PendingExitsPage /></ModulePermissionRoute>} />
        <Route path="payroll/finalized-exits" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Finalized Exits"><FinalizedExitsPage /></ModulePermissionRoute>} />
        <Route path="income-tax" element={<ModulePermissionRoute moduleKey="payroll" moduleTitle="Income Tax Management"><IncomeTaxManagement /></ModulePermissionRoute>} />
        <Route path="payroll-setup" element={<ModulePermissionRoute moduleKey="payroll_setup" moduleTitle="Payroll Setup"><PayrollSetup /></ModulePermissionRoute>} />
        <Route path="statutory-setup" element={<ModulePermissionRoute moduleKey="statutory_setup" moduleTitle="Statutory Setup"><StatutorySetup /></ModulePermissionRoute>} />
        <Route path="loans" element={<ModulePermissionRoute moduleKey="advances_loans" moduleTitle="Loans"><LoanManagement /></ModulePermissionRoute>} />
        <Route path="reimbursements" element={<ModulePermissionRoute moduleKey="reimbursements" moduleTitle="Reimbursements"><Reimbursements /></ModulePermissionRoute>} />
        <Route path="overtime" element={<ModulePermissionRoute moduleKey="overtime" moduleTitle="Overtime"><Overtime /></ModulePermissionRoute>} />

        {/* Management Modules */}
        <Route path="leave" element={<ModulePermissionRoute moduleKey="leave" moduleTitle="Leave"><Leave /></ModulePermissionRoute>} />
        <Route path="leave/on-leave" element={<ModulePermissionRoute moduleKey="leave" moduleTitle="Staff On Leave"><StaffOnLeave /></ModulePermissionRoute>} />
        <Route path="inventory" element={<ModulePermissionRoute moduleKey="inventory" moduleTitle="Inventory"><Inventory /></ModulePermissionRoute>} />
        <Route path="reports" element={<ModulePermissionRoute moduleKey="reports" moduleTitle="Reports"><Reports /></ModulePermissionRoute>} />

        {/* System & Settings Modules */}
        <Route path="all-companies" element={<ModulePermissionRoute moduleKey="company_setup" moduleTitle="All Companies"><AllCompanies /></ModulePermissionRoute>} />
        <Route path="all-company" element={<Navigate to="/admin/all-companies" replace />} />
        <Route path="company-setup" element={<ModulePermissionRoute moduleKey="company_setup" moduleTitle="Organization Setup"><CompanySetup /></ModulePermissionRoute>} />
        <Route path="work-locations" element={<ModulePermissionRoute moduleKey="work_locations" moduleTitle="Work Locations"><WorkLocations /></ModulePermissionRoute>} />
        <Route path="masters" element={<ModulePermissionRoute moduleKey="masters" moduleTitle="Masters"><Masters /></ModulePermissionRoute>} />
        <Route path="roles-permissions" element={<ModulePermissionRoute moduleKey="roles_permissions" moduleTitle="Role & Permissions"><RolePermissions /></ModulePermissionRoute>} />
        <Route path="users" element={<ModulePermissionRoute moduleKey="user_management" moduleTitle="User Management"><AdminUserManagement /></ModulePermissionRoute>} />
        <Route path="preferences" element={<ModulePermissionRoute moduleKey="preferences" moduleTitle="Preferences"><Preferences /></ModulePermissionRoute>} />
        <Route path="templates" element={<ModulePermissionRoute moduleKey="templates" moduleTitle="Templates"><Templates /></ModulePermissionRoute>} />
        <Route path="document-compliance" element={<ModulePermissionRoute moduleKey="docs_compliance" moduleTitle="Policies"><DocumentCompliance /></ModulePermissionRoute>} />
        <Route path="greetings" element={<ModulePermissionRoute moduleKey="hr_management" moduleTitle="Greetings"><Greetings /></ModulePermissionRoute>} />
        <Route path="upcoming-events" element={<ModulePermissionRoute moduleKey="hr_management" moduleTitle="Upcoming Events"><UpcomingEventsPage /></ModulePermissionRoute>} />
        <Route path="notifications" element={<ModulePermissionRoute moduleKey="notifications" moduleTitle="Notifications"><Notifications /></ModulePermissionRoute>} />
      </Route>

      {/* Employee Panel Routes */}
      <Route path="/employee" element={<EmployeeLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<EmployeeDashboard />} />
        <Route path="requests" element={<MyRequests />} />
        <Route path="requests/:categoryId" element={<EmployeeRequestCategory />} />
        <Route path="attendance" element={<MyAttendance />} />
        <Route path="leave" element={<MyLeave />} />
        <Route path="overtime" element={<MyOvertime />} />
        <Route path="salary-slips" element={<MySalarySlips />} />
        <Route path="tax-declaration" element={<EmployeeTaxDeclaration />} />
        <Route path="loans" element={<MyAdvancesLoans />} />
        <Route path="reimbursements" element={<MyReimbursements />} />
        <Route path="assets" element={<MyAssetsUniform />} />
        <Route path="uniforms" element={<MyAssetsUniform />} />
        <Route path="letters" element={<MyLetters />} />
        <Route path="documents" element={<MyDocuments />} />
        <Route path="resignation" element={<Navigate to="/employee/requests/resignation" replace />} />
        <Route path="notifications" element={<EmployeeNotifications />} />
      </Route>

      {/* Client Panel Routes */}
      <Route path="/client" element={<ClientLayout />}>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<ClientDashboard />} />
        <Route path="employees" element={<ClientEmployees />} />
        <Route path="attendance" element={<ClientAttendance />} />
        <Route path="billing" element={<ClientBilling />} />
        <Route path="reports" element={<ClientReports />} />
        <Route path="notifications" element={<ClientNotifications />} />
        <Route path="profile" element={<ClientProfile />} />
      </Route>

      {/* Catch-all */}
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
}

export default App;
