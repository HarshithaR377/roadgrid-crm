import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ActionModal } from '@/components/common/Modal';
import { useToast } from '@/context/ToastContext';
import { useCrmData } from '@/context/CrmDataContext';
import { createCustomer, updateCustomer } from '@/services/customerService';
import type { Customer } from '@/types/customer';
import { errorMessage } from '@/utils/permissions';
import { hasErrors, type FieldErrors } from './formUtils';
import {
  CustomerFields,
  customerPayload,
  emptyCustomer,
  useDuplicateCustomer,
  validateCustomerFields,
  type CustomerField,
  type CustomerFormValue,
} from './CustomerFields';

interface CustomerFormModalProps {
  /** Omit to create a new customer. */
  customer?: Customer;
  onClose: () => void;
  onSaved?: (customer: Customer) => void;
}

export function CustomerFormModal({ customer, onClose, onSaved }: CustomerFormModalProps) {
  const { refreshAll } = useCrmData();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState<CustomerFormValue>(
    customer
      ? {
          name: customer.name,
          customerType: customer.customerType ?? 'Individual',
          company: customer.company,
          phone: customer.phone,
          email: customer.email,
          location: customer.location,
          vehicleMake: customer.vehicleMake ?? '',
          vehicleModel: customer.vehicleModel ?? '',
        }
      : emptyCustomer(),
  );
  const [errors, setErrors] = useState<FieldErrors<CustomerField>>({});
  const [saving, setSaving] = useState(false);
  const { duplicate, checking } = useDuplicateCustomer(form.phone, form.email, customer?.id);

  async function save() {
    const next = validateCustomerFields(form);
    setErrors(next);
    if (hasErrors(next) || duplicate || checking) return;
    setSaving(true);
    try {
      const payload = customerPayload(form);
      const saved = customer ? await updateCustomer(customer.id, payload) : await createCustomer(payload);
      await refreshAll();
      pushToast(customer ? `Customer ${saved.name} updated` : `Customer ${saved.name} created (${saved.id})`);
      onSaved?.(saved);
      onClose();
    } catch (err) {
      pushToast(errorMessage(err, 'Could not save customer'), 'error');
      setSaving(false);
    }
  }

  return (
    <ActionModal
      title={customer ? `Edit Customer · ${customer.id}` : 'Add Customer'}
      onClose={() => !saving && onClose()}
      onConfirm={save}
      disabled={saving || !!duplicate}
      confirmLabel={saving ? 'Saving…' : customer ? 'Save Changes' : 'Create Customer'}
      size="wide"
    >
      <CustomerFields
        value={form}
        onChange={setForm}
        errors={errors}
        duplicate={duplicate}
        duplicateAction={{
          label: 'Open that customer',
          onClick: (dup) => {
            onClose();
            navigate(`/customers/${dup.id}`);
          },
        }}
        autoFocus
      />
    </ActionModal>
  );
}
