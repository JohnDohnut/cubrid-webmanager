import { useState, useEffect } from 'react';
import { useSelector, useDispatch, shallowEqual } from 'react-redux';
import { checkCmsPassword, CMS_PASSWORD_MAX_BYTES } from '@api-interfaces';
import {
  addCmsUser,
  updateCmsUser,
  setHostPassword,
  fetchCmsUsers,
  closeEditCmsUserModal,
  askHostPassword
} from '../hostSlice';

import { Modal } from '../../../components/ds/layout/Modal';
import { Button } from '../../../components/ds/foundation/Button';
import { Input } from '../../../components/ds/forms/Input';
import { Typography } from '../../../components/ds/foundation/Typography';
import PasswordChangeLink from './PasswordChangeLink';
import { Select } from '../../../components/ds/forms/Select';
import { SectionHeader } from '../../../components/ds/foundation/SectionHeader';
import { InfoBanner } from '../../../components/ds/foundation/InfoBanner';
import { useActionState } from '../../../infrastructure/hooks/useActionState';
import {
  ModalStatusLoading,
  ModalStatusSuccess,
  ModalStatusError
} from '../../../components/ds/feedback/ActionStatus';
import { useCM } from '../../../constants/useCM';
import { useResetEffect } from '../../../infrastructure/hooks/useResetEffect';

const authFields = (form) => ({
  targetid: form.targetid,
  casauth: form.casauth,
  dbcreate: form.dbcreate,
  statusmonitorauth: form.statusmonitorauth,
});
// A rejected thunk gives its text; anything else, its message.
const saveErrorText = (err) => (typeof err === 'string' ? err : err?.message);

export default function EditCMSUserModal() {
  const CM = useCM();
  const AUTH_OPTIONS = [
    { value: 'none', label: CM.noAccess },
    { value: 'monitor', label: CM.monitorOnly },
    { value: 'admin', label: CM.fullControl },
  ];
  const DB_CREATE_OPTIONS = [
    { value: 'none', label: CM.noAccess },
    { value: 'admin', label: CM.fullControl },
  ];
  const dispatch = useDispatch();
  const {
    isEditCmsUserModalOpen,
    selectedHostUid,
    cmsUserToEdit,
  } = useSelector((state) => state.host, shallowEqual);
  // The host the user list was opened for, which need not be the selected one.
  const hostUid = cmsUserToEdit?.hostUid ?? selectedHostUid;

  const isOpen = isEditCmsUserModalOpen;
  const isEditMode = !!cmsUserToEdit?.user;
  const editUser = cmsUserToEdit?.user;
  const username = isEditMode ? (editUser?.id || editUser?.name || editUser['@id'] || editUser.targetid || '') : '';
  const isAdmin = isEditMode && username === 'admin';
  // The CMS account this app logs in to the host with.
  const hostLoginId = useSelector((state) => state.host.hosts?.find((h) => h.uid === hostUid)?.id);
  // An account this window made whose permissions failed to save: saving
  // again sends only the permissions.
  const [createdId, setCreatedId] = useState(null);
  const [askPasswordOnClose, setAskPasswordOnClose] = useState(false);

  const {
    error: actionError,
    startAction,
    endSuccess,
    endError,
    resetAction,
    isLoading,
    isSuccess,
    isError
  } = useActionState();

  const [formData, setFormData] = useState({
    targetid: '',
    password: '',
    confirmPassword: '',
    casauth: 'none',
    dbcreate: 'none',
    statusmonitorauth: 'none',
  });
  // Editing keeps the password unless the user asks to change it.
  const [changePassword, setChangePassword] = useState(false);

  useEffect(() => {
    if (isOpen) resetAction();
  }, [isOpen, isEditMode, editUser, resetAction]);
  useResetEffect(() => {
    if (isOpen) {
      setChangePassword(false);
      setCreatedId(null);
      if (isEditMode && editUser) {
        const id = editUser.id || editUser.name || editUser['@id'] || editUser.targetid || '';
        const cas = editUser.casauth || editUser['@casauth'] || 'none';
        const dbc = editUser.dbcreate || editUser['@dbcreate'] || 'none';
        const sm = editUser.statusmonitorauth || editUser['@statusmonitorauth'] || 'none';

        setFormData({
          targetid: id,
          password: '',
          confirmPassword: '',
          casauth: cas,
          dbcreate: dbc,
          statusmonitorauth: sm,
        });
      } else {
        setFormData({
          targetid: '',
          password: '',
          confirmPassword: '',
          casauth: 'none',
          dbcreate: 'none',
          statusmonitorauth: 'none',
        });
      }
    }
  }, [isOpen, isEditMode, editUser]);

  const settingPassword = !isEditMode || changePassword;
  const passwordProblem = settingPassword ? checkCmsPassword(formData.password) : null;
  const passwordTooLong = passwordProblem === 'tooLong';
  const passwordMismatch = settingPassword && formData.password !== formData.confirmPassword;
  const canSave = formData.targetid && !passwordProblem && !passwordMismatch;

  // The host saves a new account in two steps (the account with its
  // permission bits, then the three fields); when only the first went
  // through, saving again sends only the permissions.
  const addUser = async () => {
    try {
      await dispatch(addCmsUser({
        hostUid,
        payload: { ...authFields(formData), password: formData.password },
      })).unwrap();
    } catch (err) {
      if (err?.permissionsNotSaved) setCreatedId(formData.targetid);
      throw err;
    }
  };

  const handleSave = async () => {
    if (!canSave) return;
    startAction();
    try {
      if (isEditMode) {
        if (changePassword) {
          await dispatch(setHostPassword({
            hostUid,
            payload: { targetid: formData.targetid, newpassword: formData.password }
          })).unwrap();
        }
        if (!isAdmin) {
          await dispatch(updateCmsUser({
            hostUid,
            payload: {
              targetid: formData.targetid,
              casauth: formData.casauth,
              dbcreate: formData.dbcreate,
              statusmonitorauth: formData.statusmonitorauth,
              dbauth: editUser.dbauth ?? editUser['@dbauth'] ?? [],
            }
          })).unwrap();
        }
        // Its saved password no longer works: ask for the new one once this
        // window closes, rather than keep or quietly replace it.
        setAskPasswordOnClose(changePassword && formData.targetid === hostLoginId);
        endSuccess(CM.userUpdatedSuccessMsg(formData.targetid));
      } else if (createdId === formData.targetid) {
        await dispatch(updateCmsUser({ hostUid, payload: { ...authFields(formData), dbauth: [] } })).unwrap();
        setCreatedId(null);
        endSuccess(CM.userCreatedSuccessMsg(formData.targetid));
      } else {
        await addUser();
        endSuccess(CM.userCreatedSuccessMsg(formData.targetid));
      }
      dispatch(fetchCmsUsers(hostUid));
    } catch (err) {
      endError(saveErrorText(err) || CM.synchronizationFailed);
    }
  };

  const handleClose = () => {
    dispatch(closeEditCmsUserModal());
    if (askPasswordOnClose) dispatch(askHostPassword(hostUid));
    setAskPasswordOnClose(false);
  };

  if (!isOpen) return null;

  if (isLoading) return (
    <Modal isOpen title={isEditMode ? CM.savingChanges : CM.creatingUser} icon="person" onClose={resetAction} maxWidth="500px" showCloseButton={false}>
      <ModalStatusLoading title={isEditMode ? CM.updating : CM.creating} />
    </Modal>
  );

  if (isSuccess) return (
    <Modal isOpen title={CM.success} icon="check_circle" iconVariant="success" onClose={handleClose} maxWidth="500px" testId="edit-cms-user">
      <ModalStatusSuccess title={CM.operationComplete} onConfirm={handleClose} />
    </Modal>
  );

  if (isError) return (
    <Modal isOpen title={CM.error} icon="error" iconVariant="danger" onClose={resetAction} maxWidth="500px">
      <ModalStatusError title={CM.failure} message={createdId === formData.targetid && !isEditMode ? CM.cmsUserPermissionsNotSaved(createdId) : undefined} error={actionError} guidance={CM.cmsUserGuidance} onRetry={handleSave} onCancel={resetAction} />
    </Modal>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      onSubmit={handleSave}
      submitDisabled={!canSave}
      title={isEditMode ? CM.editUser : CM.addManagementUserBtn}
      subtitle={isEditMode ? CM.editingUser(username) : CM.createManagementAccount}
      icon={isEditMode ? 'manage_accounts' : 'person_add'}
      maxWidth="540px"
      testId="edit-cms-user"
      footer={
        <div className="flex justify-end gap-2 w-full">
          <Button data-testid="edit-cms-user-cancel-btn" variant="ghost" onClick={handleClose}>{CM.cancel}</Button>
          <Button data-testid="edit-cms-user-save-btn" onClick={handleSave} disabled={!canSave}>
            {isEditMode ? CM.saveChanges : CM.addManagementUserBtn}
          </Button>
        </div>
      }
    >
      <div className="space-y-6">
        {isAdmin && (
          <div className="px-1">
            <InfoBanner title={CM.administratorAccount}>
              {CM.primaryAdminNotice}
            </InfoBanner>
          </div>
        )}

        {/* Account Info */}
        <section>
          <SectionHeader title={CM.accountInformation} icon="person" />
          <div className="space-y-4 px-1">
            <Input
              data-testid="edit-cms-user-targetid-input"
              label={CM.loginIdLabel}
              value={formData.targetid}
              onChange={(e) => setFormData(p => ({ ...p, targetid: e.target.value }))}
              disabled={isEditMode}
              icon="badge"
              required
            />
            <div className="grid grid-cols-2 gap-4">
              <Input
                data-testid="edit-cms-user-password-input"
                label={isEditMode ? CM.newPassword : CM.password}
                type="password"
                value={formData.password}
                onChange={(e) => setFormData(p => ({ ...p, password: e.target.value }))}
                placeholder={isEditMode ? CM.newPassword : CM.password}
                icon="lock"
                required={settingPassword}
                disabled={!settingPassword}
                describedBy={settingPassword ? 'edit-cms-user-password-hint' : undefined}
                labelAction={isEditMode ? (
                  <PasswordChangeLink
                    testId="edit-cms-user-change-password-toggle"
                    active={changePassword}
                    onChange={setChangePassword}
                  />
                ) : null}
                error={passwordTooLong ? CM.cmsPasswordTooLongMsg(CMS_PASSWORD_MAX_BYTES) : (passwordMismatch && formData.confirmPassword ? CM.passwordsDoNotMatch : null)}
              />
              <Input
                data-testid="edit-cms-user-confirm-password-input"
                label={isEditMode ? CM.confirmNewPassword : CM.passwordConfirm}
                type="password"
                value={formData.confirmPassword}
                onChange={(e) => setFormData(p => ({ ...p, confirmPassword: e.target.value }))}
                placeholder={CM.repeatPassword}
                icon="lock_clock"
                required={settingPassword}
                disabled={!settingPassword}
                error={passwordMismatch && formData.confirmPassword ? CM.passwordsDoNotMatch : null}
              />
              {/* Below both fields, so the two inputs stay level. */}
              {settingPassword && (
                <Typography id="edit-cms-user-password-hint" data-testid="edit-cms-user-password-hint" variant="p" className="col-span-2 -mt-2 ml-0.5 text-12 font-medium leading-tight text-slate-400 dark:text-slate-500">
                  {CM.cmsPasswordRuleHint(CMS_PASSWORD_MAX_BYTES)}
                </Typography>
              )}
            </div>
          </div>
        </section>

        {/* Permissions */}
        {!isAdmin && (
          <section>
            <SectionHeader title={CM.permissions} icon="shield" />
            <div className="px-1">
              <div className="rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50/70 dark:bg-white/2 p-4">
                <div className="grid grid-cols-1 gap-4">
                  <Select
                    testId="edit-cms-user-dbcreate-select"
                    label={CM.dbCreatePermission}
                    options={DB_CREATE_OPTIONS}
                    value={formData.dbcreate}
                    onChange={(e) => setFormData(p => ({ ...p, dbcreate: e.target.value }))}
                    icon="storage"
                  />
                  <Select
                    label={CM.brokerPermission}
                    options={AUTH_OPTIONS}
                    value={formData.casauth}
                    onChange={(e) => setFormData(p => ({ ...p, casauth: e.target.value }))}
                    icon="hub"
                  />
                  <Select
                    label={CM.monitoringPermission}
                    options={DB_CREATE_OPTIONS}
                    value={formData.statusmonitorauth}
                    onChange={(e) => setFormData(p => ({ ...p, statusmonitorauth: e.target.value }))}
                    icon="monitor_heart"
                  />
                </div>
              </div>
            </div>
          </section>
        )}
      </div>
    </Modal>
  );
}
