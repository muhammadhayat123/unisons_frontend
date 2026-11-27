"use client";
import React, { useState, useEffect } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  getCustomers,
  getCustomer,
  createCustomer,
  normalizeCustomerFields,
  createInquiry,
  getInquiry,
  updateInquiry,
  uploadInquiryAttachments,
  getInquiryAttachmentUrl,
  deleteInquiryAttachment,
} from '@/app/lib/api';
import { getCachedCustomers } from '@/app/lib/offline-sync';
import { compressAttachmentFiles } from '@/app/lib/image-compression';
import Toast from '@/app/components/ui/Toast';
import { LoadingSpinner } from '@/app/components/ui/LoadingSpinner';

const INITIAL_CUSTOMER_DATA = () => ({
  customer_name: '',
  inquiry_date: new Date().toISOString().split('T')[0],
  sector: '',
  factory_address: '',
  phone: '',
  ho_address: '',
  website: '',
  email: '',
  city: '',
});

export function InquiryWizard({ isAdmin = false }: { isAdmin?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const editId = searchParams.get('edit');
  const [isEditing, setIsEditing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{message: string, type: 'success'|'error'}|null>(null);

  // Existing Customers List for Dropdown
  const [existingCustomers, setExistingCustomers] = useState<any[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);

  // Form State
  const [customerId, setCustomerId] = useState<number | string | null>(null);
  const [customerData, setCustomerData] = useState(INITIAL_CUSTOMER_DATA);

  const [personnel, setPersonnel] = useState<any[]>([]);
  
  const [additionalInfo, setAdditionalInfo] = useState({
    employee: '', source: '', local_import: 'Local', new_repeat: 'New',
    repeat_case_no: '', req_origin: '', incoterms: '', department: '', sub_department: '', currency: ''
  });

  const [furnaceDetails, setFurnaceDetails] = useState({
    no_of_furnaces: '',
    tpd: '',
    furnaces: Array.from({ length: 6 }, () => ({ furnace_no: '', capacity_ton: '', capacity_mw: '' })) as any[],
  });

  const [ccmDetails, setCcmDetails] = useState({
    radius: '', length_of_tube: '', manual_open_tanky: '', strands: '',
    cmt_size: '', sgm_size: '', tundish_nozzle_size: '', supplier: ''
  });

  const [rollingMill, setRollingMill] = useState({
    plant_capacity_tpd: '', plant_capacity_tph: '', supplier: '', total_stands: 0,
    stands: [] as any[]
  });

  const [products, setProducts] = useState<any[]>([]);
  
  const [specialInstructions, setSpecialInstructions] = useState('');
  
  const [signatures, setSignatures] = useState({
    unisons_sales_rep: '', customer_signature: ''
  });

  // Drawings & Attachments State
  const [attachmentFiles, setAttachmentFiles] = useState<File[]>([]);
  const [existingAttachments, setExistingAttachments] = useState<any[]>([]);

  useEffect(() => {
    fetchExistingCustomers();
  }, []);

  useEffect(() => {
    if (editId) {
      setIsEditing(true);
      loadInquiry(editId as string);
    }
  }, [editId]);

  async function fetchExistingCustomers() {
    try {
      setLoadingCustomers(true);
      // Immediately populate from IndexedDB cached_customers if available so dropdown works offline with zero delay
      const cached = await getCachedCustomers();
      if (cached.length > 0) {
        setExistingCustomers(cached);
      }
      const res = await getCustomers({ limit: 500 });
      if (res?.customers && res.customers.length > 0) {
        setExistingCustomers(res.customers);
      }
    } catch (err: any) {
      // Fallback to IndexedDB cached_customers if offline
      const cached = await getCachedCustomers();
      if (cached.length > 0) {
        setExistingCustomers(cached);
      }
    } finally {
      setLoadingCustomers(false);
    }
  }

  function mapPersonnelRecords(records: any[] = []) {
    return records.map((p: any) => ({
      id: p.id,
      personnel_ref_id: p.personnel_ref_id || '',
      cp_name: p.cp_name || p.concerned_person || '',
      concerned_person: p.cp_name || p.concerned_person || '',
      desg: p.desg || p.designation || '',
      designation: p.desg || p.designation || '',
      department: p.department || '',
      email: p.email || '',
      phone: p.phone || '',
    }));
  }

  async function handleSelectExistingCustomer(selectedIdStr: string) {
    if (!selectedIdStr) {
      handleClearCustomerSelection();
      return;
    }

    const selectedId: number | string = selectedIdStr.startsWith('temp_cust_')
      ? selectedIdStr
      : Number(selectedIdStr);
    setCustomerId(selectedId);

    const found = existingCustomers.find((c) => String(c.id) === String(selectedId));
    if (found) {
      setCustomerData((prev) => ({
        ...prev,
        customer_name: found.customer_name || '',
        sector: found.sector || '',
        city: found.city || '',
        email: found.email || '',
        phone: found.phone || '',
        website: found.website || '',
        factory_address: found.factory_address || '',
        ho_address: found.ho_address || '',
      }));

      if (Array.isArray(found.personnel)) {
        setPersonnel(mapPersonnelRecords(found.personnel));
      }
    }

    // Fetch full customer profile if addresses or personnel were not present in list payload
    if (!String(selectedId).startsWith('temp_cust_') && (!found || found.factory_address === undefined || !Array.isArray(found.personnel))) {
      try {
        const fullCustomer = await getCustomer(selectedId);
        if (fullCustomer) {
          setCustomerData((prev) => ({
            ...prev,
            customer_name: fullCustomer.customer_name || '',
            sector: fullCustomer.sector || '',
            city: fullCustomer.city || '',
            email: fullCustomer.email || '',
            phone: fullCustomer.phone || '',
            website: fullCustomer.website || '',
            factory_address: fullCustomer.factory_address || '',
            ho_address: fullCustomer.ho_address || '',
          }));
          setPersonnel(mapPersonnelRecords(fullCustomer.personnel || []));
        }
      } catch {
        // Ignore fallback error if already populated from list
      }
    }
  }

  function handleClearCustomerSelection() {
    setCustomerId(null);
    setCustomerData(INITIAL_CUSTOMER_DATA());
    setPersonnel([]);
  }

  async function loadInquiry(id: string | number) {
    try {
      setLoading(true);
      const res = await getInquiry(id);
      if (res.customer?.id || res.customer_id) {
        setCustomerId(res.customer?.id || res.customer_id);
      }
      if (res.customer) {
        setCustomerData((prev) => ({
          ...prev,
          customer_name: res.customer.customer_name || '',
          sector: res.customer.sector || '',
          city: res.customer.city || '',
          email: res.customer.email || '',
          phone: res.customer.phone || '',
          website: res.customer.website || '',
          factory_address: res.customer.factory_address || '',
          ho_address: res.customer.ho_address || '',
        }));
        if (Array.isArray(res.customer.personnel)) {
          setPersonnel(mapPersonnelRecords(res.customer.personnel));
        }
      }
      if (res.additional_info) {
        setAdditionalInfo({
          employee: res.additional_info.employee || '',
          source: res.additional_info.source || '',
          local_import: res.additional_info.local_import || 'Local',
          new_repeat: res.additional_info.new_repeat || 'New',
          repeat_case_no: res.additional_info.repeat_case_no || '',
          req_origin: res.additional_info.req_origin || '',
          incoterms: res.additional_info.incoterms || '',
          department: res.additional_info.department || '',
          sub_department: res.additional_info.sub_department || '',
          currency: res.additional_info.currency || ''
        });
      }
      if (res.furnace_details) {
        const loadedFurnaces = Array.isArray(res.furnace_details.furnaces) ? [...res.furnace_details.furnaces] : [];
        while (loadedFurnaces.length < 6) {
          loadedFurnaces.push({ furnace_no: '', capacity_ton: '', capacity_mw: '' });
        }
        setFurnaceDetails({
          no_of_furnaces: res.furnace_details.no_of_furnaces ?? '',
          tpd: res.furnace_details.tpd?.toString() || '',
          furnaces: loadedFurnaces,
        });
      }
      if (res.ccm_details) {
        setCcmDetails({
          radius: res.ccm_details.radius || '',
          length_of_tube: res.ccm_details.length_of_tube || '',
          manual_open_tanky: res.ccm_details.manual_open_tanky || '',
          strands: res.ccm_details.strands?.toString() || '',
          cmt_size: res.ccm_details.cmt_size || '',
          sgm_size: res.ccm_details.sgm_size || '',
          tundish_nozzle_size: res.ccm_details.tundish_nozzle_size || '',
          supplier: res.ccm_details.supplier || ''
        });
      }
      if (res.rolling_mill_details) {
        setRollingMill({
          plant_capacity_tpd: res.rolling_mill_details.plant_capacity_tpd?.toString() || '',
          plant_capacity_tph: res.rolling_mill_details.plant_capacity_tph?.toString() || '',
          supplier: res.rolling_mill_details.supplier || '',
          total_stands: res.rolling_mill_details.total_stands || 0,
          stands: res.rolling_mill_details.stands || []
        });
      }
      if (res.products) {
        setProducts(res.products.map((p: any) => ({
          ...p,
          quantity: p.quantity?.toString() || '',
          no_of_item: p.no_of_item?.toString() || ''
        })));
      }
      if (res.special_instructions) {
        setSpecialInstructions(res.special_instructions.special_instructions || '');
      }
      if (res.signature) {
        setSignatures({
          unisons_sales_rep: res.signature.unisons_sales_rep || '',
          customer_signature: res.signature.customer_signature || ''
        });
      }
      if (Array.isArray(res.attachments)) {
        setExistingAttachments(res.attachments);
      }
    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
    } finally {
      setLoading(false);
    }
  }

  const submitForm = async () => {
    try {
      setLoading(true);
      let finalCustomerId = customerId;

      const normalizedPersonnel = personnel
        .map((p: any) => ({
          cp_name: (p.cp_name || p.concerned_person || '').trim(),
          concerned_person: (p.cp_name || p.concerned_person || '').trim(),
          desg: p.desg || p.designation || '',
          designation: p.desg || p.designation || '',
          department: p.department || '',
          email: p.email || '',
          phone: p.phone || '',
        }))
        .map(normalizeCustomerFields)
        .filter(p => Object.values(p).some(Boolean));

      if (!finalCustomerId) {
        const cRes = await createCustomer({
          customer_name: customerData.customer_name.trim(),
          sector: customerData.sector,
          city: customerData.city,
          email: customerData.email,
          phone: customerData.phone,
          website: customerData.website,
          factory_address: customerData.factory_address,
          ho_address: customerData.ho_address,
          personnel: normalizedPersonnel,
        });
        finalCustomerId = cRes.id;
        // Refresh cached customers list in state so any temp_cust_* is immediately selectable
        const updatedCached = await getCachedCustomers();
        if (updatedCached.length > 0) {
          setExistingCustomers(updatedCached);
        }
      }

      const pNum = (val: any) => (val === '' || val === null || val === undefined) ? null : Number(val);
      const pInt = (val: any) => (val === '' || val === null || val === undefined) ? null : parseInt(val, 10);
      const cleanEnum = (val: any) => val === '' ? null : val;

      const pStr = (val: any) => (val === '' || val === null || val === undefined) ? null : String(val);

      // Trim trailing empty furnace slots while keeping position of filled slots (up to 6+)
      const mappedFurnaces = furnaceDetails.furnaces.map((f: any) => ({
        furnace_no: f.furnace_no ? String(f.furnace_no) : null,
        capacity_ton: pNum(f.capacity_ton),
        capacity_mw: pNum(f.capacity_mw),
      }));
      let lastNonEmptyFurnaceIdx = -1;
      mappedFurnaces.forEach((f: any, idx: number) => {
        if (f.furnace_no !== null || f.capacity_ton !== null || f.capacity_mw !== null) {
          lastNonEmptyFurnaceIdx = idx;
        }
      });
      const finalFurnaces = lastNonEmptyFurnaceIdx >= 0 ? mappedFurnaces.slice(0, lastNonEmptyFurnaceIdx + 1) : [];

      const payload = {
        customer_id: finalCustomerId,
        customer_details: normalizeCustomerFields(customerData),
        personnel: normalizedPersonnel,
        additional_info: {
          ...additionalInfo,
          local_import: cleanEnum(additionalInfo.local_import),
          new_repeat: cleanEnum(additionalInfo.new_repeat)
        },
        furnace_details: {
          ...furnaceDetails,
          no_of_furnaces: pInt(furnaceDetails.no_of_furnaces),
          tpd: pNum(furnaceDetails.tpd),
          furnaces: finalFurnaces,
        },
        ccm_details: {
          ...ccmDetails,
          strands: pStr(ccmDetails.strands),
        },
        rolling_mill_details: {
          ...rollingMill,
          plant_capacity_tpd: pNum(rollingMill.plant_capacity_tpd),
          plant_capacity_tph: pNum(rollingMill.plant_capacity_tph),
          total_stands: pInt(rollingMill.total_stands),
          stands: rollingMill.stands
            .map((s: any) => ({
              mill_type: cleanEnum(s.mill_type),
              stand_code: cleanEnum(s.stand_code),
              arrangement_type: cleanEnum(s.arrangement_type),
            }))
            .filter((s: any) => s.mill_type || s.stand_code || s.arrangement_type),
        },
        products: products.map((p: any) => ({
          product_name: p.product_name || '',
          department: pStr(p.department),
          remarks: pStr(p.remarks),
          no_of_item: pStr(p.no_of_item),
          detailed_specifications: pStr(p.detailed_specifications),
          required_model_number: pStr(p.required_model_number),
          picture_name_plate: pStr(p.picture_name_plate),
          quantity: pStr(p.quantity),
          application_usage: pStr(p.application_usage),
          installed_location: pStr(p.installed_location),
          required_brand: pStr(p.required_brand),
          new_replacement: cleanEnum(p.new_replacement),
          drawing: pStr(p.drawing),
          layout: pStr(p.layout),
          existing_brand_or_model: pStr(p.existing_brand_or_model),
        })),
        special_instructions: { special_instructions: specialInstructions },
        signature: signatures
      };

      let savedInquiryId: number | string | null = null;
      let isQueuedOffline = false;
      if (isEditing && editId) {
        await updateInquiry(Number(editId), payload);
        savedInquiryId = Number(editId);
      } else {
        const createdRes = await createInquiry(payload, attachmentFiles);
        savedInquiryId = createdRes?.id;
        isQueuedOffline = Boolean(createdRes?.is_offline);
      }

      if (!isQueuedOffline && savedInquiryId && attachmentFiles.length > 0) {
        await uploadInquiryAttachments(savedInquiryId, attachmentFiles);
      }

      setToast({
        message: isQueuedOffline
          ? 'Saved offline! Customer & Inquiry queued in IndexedDB and will auto-sync when internet returns.'
          : isEditing
          ? 'Inquiry updated successfully!'
          : 'Inquiry created successfully!',
        type: 'success',
      });
      
      setTimeout(() => {
        router.push(isAdmin ? `/admin/inquiries` : `/seller/inquiries`);
      }, 1500);

    } catch (err: any) {
      setToast({ message: err.message, type: 'error' });
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto pb-12 px-0">
      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
      
      <div className="mb-6 flex items-center justify-between border-b border-gray-200 pb-4">
        <h1 className="text-2xl font-bold text-gray-900">{isEditing ? 'Edit Inquiry' : 'Create New Inquiry'}</h1>
      </div>

      <div className="space-y-6">
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step1Customer 
            customerId={customerId}
            existingCustomers={existingCustomers}
            loadingCustomers={loadingCustomers}
            onSelectCustomer={handleSelectExistingCustomer}
            onClearCustomer={handleClearCustomerSelection}
            data={customerData}
            setData={setCustomerData}
          />
        </div>
        
        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step2Personnel personnel={personnel} setPersonnel={setPersonnel} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step3Additional data={additionalInfo} setData={setAdditionalInfo} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step4Furnace data={furnaceDetails} setData={setFurnaceDetails} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step5CCM data={ccmDetails} setData={setCcmDetails} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step6RollingMill data={rollingMill} setData={setRollingMill} />
          <div className="mt-6 border-t pt-6">
            <Step7Stands data={rollingMill} setData={setRollingMill} />
          </div>
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step8Products data={products} setData={setProducts} />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step9Extra 
            instructions={specialInstructions} setInstructions={setSpecialInstructions}
            signatures={signatures} setSignatures={setSignatures}
          />
        </div>

        <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-6">
          <Step10Attachments
            files={attachmentFiles}
            setFiles={setAttachmentFiles}
            existingAttachments={existingAttachments}
            setExistingAttachments={setExistingAttachments}
            inquiryId={editId}
            onError={(msg: string) => setToast({ message: msg, type: 'error' })}
          />
        </div>
      </div>

      <div className="mt-8 flex justify-end">
        <button 
          onClick={() => {
            if (!customerData.customer_name.trim() || !customerData.city.trim() || !customerData.phone.trim()) {
              setToast({ message: 'Customer, city, and phone are required', type: 'error' });
              window.scrollTo({ top: 0, behavior: 'smooth' });
              return;
            }
            if (products.length > 0 && products.some(p => !p.product_name)) {
              setToast({ message: 'All products must have a name', type: 'error' });
              return;
            }
            submitForm();
          }}
          disabled={loading}
          className="w-full sm:w-auto flex items-center justify-center rounded-lg bg-orange-600 px-8 py-3 text-base font-bold text-white hover:bg-orange-700 shadow-sm disabled:opacity-50 transition-colors"
        >
          {loading ? <LoadingSpinner className="h-5 w-5 mr-3 text-white" /> : null}
          {isEditing ? "Save Changes" : "Submit Inquiry"}
        </button>
      </div>
    </div>
  );
}

// -- Steps Components --

const inputClass =
  "w-full p-2.5 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors";

function Step1Customer({
  customerId,
  existingCustomers,
  loadingCustomers,
  onSelectCustomer,
  onClearCustomer,
  data,
  setData,
}: any) {
  const selectedCustomerObj = existingCustomers?.find((c: any) => String(c.id) === String(customerId));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold text-gray-900">Customer Details</h2>
        {selectedCustomerObj && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-3 py-1 text-xs font-semibold text-orange-700 border border-orange-200">
            Linked: {selectedCustomerObj.customer_ref_id}
          </span>
        )}
      </div>

      {/* Existing Customer Dropdown */}
      <div className="rounded-xl bg-orange-50/50 border border-orange-200/80 p-4">
        <label
          htmlFor="existing-customer-select"
          className="block text-sm font-semibold text-gray-800 mb-1.5"
        >
          Select Existing Customer (Optional)
        </label>
        <div className="flex flex-col sm:flex-row sm:items-center gap-2">
          <select
            id="existing-customer-select"
            value={customerId ?? ''}
            disabled={loadingCustomers}
            onChange={(e) => onSelectCustomer(e.target.value)}
            className="w-full sm:flex-1 p-2.5 bg-white border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-orange-500/20 focus:border-orange-500 transition-colors"
          >
            <option value="">
              -- Choose Existing Customer or type manually below --
            </option>
            {existingCustomers.map((c: any) => (
              <option key={c.id} value={c.id}>
                {c.customer_name} ({c.customer_ref_id}) - {c.city || 'N/A'}
              </option>
            ))}
          </select>
          {customerId !== null && (
            <button
              type="button"
              onClick={onClearCustomer}
              title="Clear Selection"
              className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
            >
              <span>✕</span>
              <span className="hidden sm:inline">Clear Selection</span>
            </button>
          )}
        </div>
        <p className="mt-1.5 text-xs text-gray-500">
          Selecting a customer auto-fills their profile and contact persons below. All fields remain editable.
        </p>
      </div>
      
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Customer Name *</label>
          <input
            required
            value={data.customer_name}
            onChange={e=>setData({...data, customer_name: e.target.value})}
            placeholder="Enter customer name"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Inquiry Date</label>
          <input
            type="date"
            value={data.inquiry_date}
            onChange={e=>setData({...data, inquiry_date: e.target.value})}
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Sector</label>
          <input
            value={data.sector}
            onChange={e=>setData({...data, sector: e.target.value})}
            placeholder="e.g. Steel, Manufacturing"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">City *</label>
          <input
            required
            value={data.city}
            onChange={e=>setData({...data, city: e.target.value})}
            placeholder="e.g. Karachi, Lahore"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
          <input
            type="email"
            value={data.email}
            onChange={e=>setData({...data, email: e.target.value})}
            placeholder="contact@company.com"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Phone *</label>
          <input
            required
            value={data.phone}
            onChange={e=>setData({...data, phone: e.target.value})}
            placeholder="+92-XXX-XXXXXXX"
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Website</label>
          <input
            value={data.website}
            onChange={e=>setData({...data, website: e.target.value})}
            placeholder="www.example.com"
            className={inputClass}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">Factory Address</label>
          <textarea
            value={data.factory_address}
            onChange={e=>setData({...data, factory_address: e.target.value})}
            className={inputClass}
            rows={2}
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-sm font-medium text-gray-700 mb-1">HO Address</label>
          <textarea
            value={data.ho_address}
            onChange={e=>setData({...data, ho_address: e.target.value})}
            className={inputClass}
            rows={2}
          />
        </div>
      </div>
    </div>
  );
}

function Step2Personnel({ personnel, setPersonnel }: any) {
  const addPerson = () =>
    setPersonnel([
      ...personnel,
      { cp_name: '', concerned_person: '', desg: '', designation: '', department: '', email: '', phone: '' },
    ]);

  const update = (idx: number, field: string, val: string) => {
    const newP = [...personnel];
    const updatedItem = { ...newP[idx], [field]: val };
    if (field === 'cp_name' || field === 'concerned_person') {
      updatedItem.cp_name = val;
      updatedItem.concerned_person = val;
    }
    if (field === 'desg' || field === 'designation') {
      updatedItem.desg = val;
      updatedItem.designation = val;
    }
    newP[idx] = updatedItem;
    setPersonnel(newP);
  };

  const remove = (idx: number) => setPersonnel(personnel.filter((_: any, i: number) => i !== idx));

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center border-b border-gray-100 pb-2">
        <h2 className="text-xl font-bold text-gray-900">Personnel Details</h2>
        <button
          type="button"
          onClick={addPerson}
          className="text-sm border border-orange-200 bg-orange-50 px-3.5 py-1.5 rounded-lg font-semibold text-orange-700 hover:bg-orange-100 transition-colors"
        >
          + Add Row
        </button>
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-200">
        <table className="min-w-[640px] w-full divide-y divide-gray-200 text-sm">
          <thead className="bg-gray-50">
            <tr>
              <th className="px-3 py-2.5 text-center text-xs font-bold text-gray-700 uppercase border-r border-gray-200">
                Concerned Person
              </th>
              <th className="px-3 py-2.5 text-center text-xs font-bold text-gray-700 uppercase border-r border-gray-200">
                Department
              </th>
              <th className="px-3 py-2.5 text-center text-xs font-bold text-gray-700 uppercase border-r border-gray-200">
                Designation
              </th>
              <th className="px-3 py-2.5 text-center text-xs font-bold text-gray-700 uppercase border-r border-gray-200">
                Email
              </th>
              <th className="px-3 py-2.5 text-center text-xs font-bold text-gray-700 uppercase border-r border-gray-200">
                Phone
              </th>
              <th className="px-2 py-2.5 text-center text-xs font-bold text-gray-500 uppercase w-12">
                ✕
              </th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-200">
            {personnel.map((p: any, i: number) => (
              <tr key={i} className="hover:bg-gray-50/60">
                <td className="p-2 border-r border-gray-200">
                  <input
                    value={p.cp_name ?? p.concerned_person ?? ''}
                    onChange={(e) => update(i, 'cp_name', e.target.value)}
                    placeholder="Concerned Person"
                    className={inputClass}
                  />
                </td>
                <td className="p-2 border-r border-gray-200">
                  <input
                    value={p.department || ''}
                    onChange={(e) => update(i, 'department', e.target.value)}
                    placeholder="Department"
                    className={inputClass}
                  />
                </td>
                <td className="p-2 border-r border-gray-200">
                  <input
                    value={p.desg ?? p.designation ?? ''}
                    onChange={(e) => update(i, 'desg', e.target.value)}
                    placeholder="Designation"
                    className={inputClass}
                  />
                </td>
                <td className="p-2 border-r border-gray-200">
                  <input
                    type="email"
                    value={p.email || ''}
                    onChange={(e) => update(i, 'email', e.target.value)}
                    placeholder="Email"
                    className={inputClass}
                  />
                </td>
                <td className="p-2 border-r border-gray-200">
                  <input
                    value={p.phone || ''}
                    onChange={(e) => update(i, 'phone', e.target.value)}
                    placeholder="Phone"
                    className={inputClass}
                  />
                </td>
                <td className="p-2 text-center">
                  <button
                    type="button"
                    onClick={() => remove(i)}
                    className="text-red-500 hover:text-red-700 text-xs font-bold"
                    title="Remove row"
                  >
                    ✕
                  </button>
                </td>
              </tr>
            ))}
            {personnel.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-4 text-center text-sm text-gray-500 italic bg-gray-50/40">
                  No personnel rows yet. Select an existing customer above or click &quot;+ Add Row&quot; to add Concerned Person details.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Step3Additional({ data, setData }: any) {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between border-b border-gray-100 pb-2">
        <h2 className="text-xl font-bold text-gray-900">
          Additional Information <span className="text-sm font-medium italic text-gray-600">(Mandatory)</span>
        </h2>
      </div>

      {/* Row 1: Employee | Source | Local/Import | New/Repeat | Repeat Case# */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Employee</label>
          <input
            value={data.employee}
            onChange={(e) => setData({ ...data, employee: e.target.value })}
            placeholder="Employee name"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Source</label>
          <input
            list="inquiry-source-options"
            value={data.source}
            onChange={(e) => setData({ ...data, source: e.target.value })}
            placeholder="e.g. Visit, Email, Call"
            className={inputClass}
          />
          <datalist id="inquiry-source-options">
            <option value="Visit" />
            <option value="Direct Visit" />
            <option value="Email" />
            <option value="Phone / Cold Call" />
            <option value="Website" />
            <option value="Referral" />
            <option value="Exhibition" />
            <option value="Repeat Customer" />
          </datalist>
        </div>

        {/* Local / Import two-box selector matching physical form */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Local / Import</label>
          <div className="grid grid-cols-2 rounded-lg border border-gray-300 overflow-hidden bg-white">
            {(['Local', 'Import'] as const).map((opt) => {
              const active = data.local_import === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setData({ ...data, local_import: opt })}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-semibold border-r last:border-r-0 border-gray-300 transition-colors ${
                    active ? 'bg-orange-50 text-orange-700' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                      active ? 'border-orange-600 bg-orange-600 text-white' : 'border-gray-400 bg-white'
                    }`}
                  >
                    {active ? '✓' : ''}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* New / Repeat two-box selector matching physical form */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">New / Repeat</label>
          <div className="grid grid-cols-2 rounded-lg border border-gray-300 overflow-hidden bg-white">
            {(['New', 'Repeat'] as const).map((opt) => {
              const active = data.new_repeat === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setData({ ...data, new_repeat: opt })}
                  className={`flex items-center justify-center gap-1.5 py-2.5 px-2 text-xs font-semibold border-r last:border-r-0 border-gray-300 transition-colors ${
                    active ? 'bg-orange-50 text-orange-700' : 'bg-white text-gray-700 hover:bg-gray-50'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded border text-[10px] ${
                      active ? 'border-orange-600 bg-orange-600 text-white' : 'border-gray-400 bg-white'
                    }`}
                  >
                    {active ? '✓' : ''}
                  </span>
                  <span>{opt}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Repeat Case#</label>
          <input
            value={data.repeat_case_no}
            onChange={(e) => setData({ ...data, repeat_case_no: e.target.value })}
            placeholder="Repeat Case#"
            className={inputClass}
          />
        </div>
      </div>

      {/* Row 2: Req. Origin | IncoTerms | Dept. | Sub Dept. | Currency */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Req. Origin</label>
          <input
            value={data.req_origin}
            onChange={(e) => setData({ ...data, req_origin: e.target.value })}
            placeholder="Req. Origin"
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">IncoTerms</label>
          <input
            list="incoterms-options"
            value={data.incoterms}
            onChange={(e) => setData({ ...data, incoterms: e.target.value })}
            placeholder="IncoTerms"
            className={inputClass}
          />
          <datalist id="incoterms-options">
            <option value="EXW" />
            <option value="FOB" />
            <option value="CFR" />
            <option value="CIF" />
            <option value="DDP" />
            <option value="FCA" />
          </datalist>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Dept.</label>
          <input
            value={data.department}
            onChange={(e) => setData({ ...data, department: e.target.value })}
            placeholder="Dept."
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Sub Dept.</label>
          <input
            value={data.sub_department}
            onChange={(e) => setData({ ...data, sub_department: e.target.value })}
            placeholder="Sub Dept."
            className={inputClass}
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Currency</label>
          <input
            list="currency-options"
            value={data.currency}
            onChange={(e) => setData({ ...data, currency: e.target.value })}
            placeholder="Currency"
            className={inputClass}
          />
          <datalist id="currency-options">
            <option value="PKR" />
            <option value="USD" />
            <option value="EUR" />
            <option value="RMB" />
            <option value="GBP" />
          </datalist>
        </div>
      </div>
    </div>
  );
}

function Step4Furnace({ data, setData }: any) {
  // Ensure at least 6 furnace groups (matching the 6 [Ton | MW | No.] groups on the physical form)
  const furnaceGroups =
    data.furnaces && data.furnaces.length >= 6
      ? data.furnaces
      : [
          ...(data.furnaces || []),
          ...Array.from({ length: Math.max(0, 6 - (data.furnaces?.length || 0)) }, () => ({
            furnace_no: '',
            capacity_ton: '',
            capacity_mw: '',
          })),
        ];

  const updateFurnaceField = (idx: number, field: string, value: string) => {
    const arr = furnaceGroups.map((item: any) => ({ ...item }));
    arr[idx] = { ...arr[idx], [field]: value };
    setData({ ...data, furnaces: arr });
  };

  return (
    <div className="space-y-4">
      <div className="border-b border-gray-100 pb-2">
        <h2 className="text-xl font-bold text-gray-900">
          Furnace Details <span className="text-sm font-medium italic text-gray-600">(Optional for New Customers)</span>
        </h2>
      </div>

      {/* Physical Form Layout: No. Of Furnaces [ ] | Capacity: 6 x [Ton | MW | No.] | TPD [ ] */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md">
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">No. Of Furnaces</label>
          <input
            type="number"
            min={0}
            value={data.no_of_furnaces}
            onChange={(e) => setData({ ...data, no_of_furnaces: e.target.value })}
            placeholder="e.g. 2"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-xs font-bold text-gray-700 mb-1">TPD</label>
          <input
            type="number"
            step="any"
            value={data.tpd}
            onChange={(e) => setData({ ...data, tpd: e.target.value })}
            placeholder="TPD"
            className={inputClass}
          />
        </div>
      </div>

      <div>
        <p className="text-xs font-bold text-gray-700 uppercase tracking-wide mb-2">
          Capacity (6 Furnace Slots: Ton / MW / No.)
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {furnaceGroups.slice(0, 6).map((f: any, idx: number) => (
            <div key={idx} className="rounded-lg border border-gray-300 bg-gray-50/60 overflow-hidden">
              <div className="bg-gray-100 px-3 py-1.5 border-b border-gray-200 flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700">Furnace Slot #{idx + 1}</span>
                <span className="text-[11px] font-semibold text-gray-500">Ton / MW / No.</span>
              </div>
              <div className="grid grid-cols-3 divide-x divide-gray-200 bg-white">
                <div className="p-1.5">
                  <label className="block text-[10px] font-bold text-gray-500 text-center uppercase mb-1">
                    Ton
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={f.capacity_ton ?? ''}
                    onChange={(e) => updateFurnaceField(idx, 'capacity_ton', e.target.value)}
                    placeholder="Ton"
                    className="w-full rounded border border-gray-200 p-1.5 text-center text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div className="p-1.5">
                  <label className="block text-[10px] font-bold text-gray-500 text-center uppercase mb-1">
                    MW
                  </label>
                  <input
                    type="number"
                    step="any"
                    value={f.capacity_mw ?? ''}
                    onChange={(e) => updateFurnaceField(idx, 'capacity_mw', e.target.value)}
                    placeholder="MW"
                    className="w-full rounded border border-gray-200 p-1.5 text-center text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
                <div className="p-1.5">
                  <label className="block text-[10px] font-bold text-gray-500 text-center uppercase mb-1">
                    No.
                  </label>
                  <input
                    value={f.furnace_no ?? ''}
                    onChange={(e) => updateFurnaceField(idx, 'furnace_no', e.target.value)}
                    placeholder="No."
                    className="w-full rounded border border-gray-200 p-1.5 text-center text-xs focus:border-orange-500 focus:outline-none"
                  />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function Step5CCM({ data, setData }: any) {
  return (
    <div className="space-y-4">
      <div className="border-b border-gray-100 pb-2">
        <h2 className="text-xl font-bold text-gray-900">
          CCM Details <span className="text-sm font-medium italic text-gray-600">(Optional for New Customers)</span>
        </h2>
      </div>

      {/* Row 1 on physical form: Radius | Length of Tube | Manual/Open Tanky | Strands | CMT Size */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Radius</label>
          <input
            value={data.radius}
            onChange={(e) => setData({ ...data, radius: e.target.value })}
            placeholder="e.g. 5m"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Length of Tube</label>
          <input
            value={data.length_of_tube}
            onChange={(e) => setData({ ...data, length_of_tube: e.target.value })}
            placeholder="e.g. 780"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Manual/Open Tanky</label>
          <input
            list="manual-open-tanky-options"
            value={data.manual_open_tanky}
            onChange={(e) => setData({ ...data, manual_open_tanky: e.target.value })}
            placeholder="Manual / Open / Tanky"
            className={inputClass}
          />
          <datalist id="manual-open-tanky-options">
            <option value="Manual" />
            <option value="Open" />
            <option value="Tanky" />
            <option value="Manual / Open Tanky" />
          </datalist>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Strands</label>
          <input
            value={data.strands}
            onChange={(e) => setData({ ...data, strands: e.target.value })}
            placeholder="Strands"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">CMT Size</label>
          <input
            value={data.cmt_size}
            onChange={(e) => setData({ ...data, cmt_size: e.target.value })}
            placeholder="e.g. 100x100x12"
            className={inputClass}
          />
        </div>
      </div>

      {/* Row 2 on physical form: SGM Size | Tundish Nozzle Size | Supplier */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">SGM Size</label>
          <input
            value={data.sgm_size}
            onChange={(e) => setData({ ...data, sgm_size: e.target.value })}
            placeholder="e.g. 18mm"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Tundish Nozzle Size</label>
          <input
            value={data.tundish_nozzle_size}
            onChange={(e) => setData({ ...data, tundish_nozzle_size: e.target.value })}
            placeholder="e.g. 12, 13"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Supplier</label>
          <input
            value={data.supplier}
            onChange={(e) => setData({ ...data, supplier: e.target.value })}
            placeholder="e.g. Asian Trader"
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}

const STAND_CODES_ORDERED = ['RM1', 'RM2', 'RM3', 'IM1', 'IM2', 'IM3', 'FM1', 'FM2', 'FM3'] as const;

const DEFAULT_MILL_TYPE_BY_CODE: Record<string, string> = {
  RM1: 'Roughing Mill',
  RM2: 'Roughing Mill',
  RM3: 'Roughing Mill',
  IM1: 'Intermediate Mill',
  IM2: 'Intermediate Mill',
  IM3: 'Intermediate Mill',
  FM1: 'Finishing Mill',
  FM2: 'Finishing Mill',
  FM3: 'Finishing Mill',
};

function Step6RollingMill({ data, setData }: any) {
  return (
    <div className="space-y-4">
      <div className="border-b border-gray-100 pb-2">
        <h2 className="text-xl font-bold text-gray-900">
          Rolling Mill Details <span className="text-sm font-medium italic text-gray-600">(Optional for New Customers)</span>
        </h2>
      </div>
      {/* Top Row on physical form: Plant Capacity (TPD) | Plant Capacity (TPH) | Supplier */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Plant Capacity (TPD)</label>
          <input
            type="number"
            step="any"
            value={data.plant_capacity_tpd}
            onChange={(e) => setData({ ...data, plant_capacity_tpd: e.target.value })}
            placeholder="Plant Capacity (TPD)"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Plant Capacity (TPH)</label>
          <input
            type="number"
            step="any"
            value={data.plant_capacity_tph}
            onChange={(e) => setData({ ...data, plant_capacity_tph: e.target.value })}
            placeholder="Plant Capacity (TPH)"
            className={inputClass}
          />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Supplier</label>
          <input
            value={data.supplier}
            onChange={(e) => setData({ ...data, supplier: e.target.value })}
            placeholder="Supplier"
            className={inputClass}
          />
        </div>
      </div>
    </div>
  );
}

function Step7Stands({ data, setData }: any) {
  const getStandEntry = (code: string) => {
    if (code === 'FC') {
      return (data.stands || []).find(
        (s: any) => !s.stand_code && s.mill_type === 'Fully Continuous'
      );
    }
    return (data.stands || []).find((s: any) => s.stand_code === code);
  };

  const setArrangementForStand = (code: string, arrangementVal: string) => {
    const stands = [...(data.stands || [])];
    if (code === 'FC') {
      const idx = stands.findIndex((s: any) => !s.stand_code && s.mill_type === 'Fully Continuous');
      if (idx >= 0) {
        if (!arrangementVal) {
          stands.splice(idx, 1);
        } else {
          stands[idx] = { ...stands[idx], mill_type: 'Fully Continuous', arrangement_type: arrangementVal };
        }
      } else if (arrangementVal) {
        stands.push({
          stand_code: '',
          mill_type: 'Fully Continuous',
          arrangement_type: arrangementVal,
        });
      }
      setData({ ...data, stands });
      return;
    }

    const idx = stands.findIndex((s: any) => s.stand_code === code);
    if (idx >= 0) {
      if (!arrangementVal) {
        stands.splice(idx, 1);
      } else {
        stands[idx] = {
          ...stands[idx],
          stand_code: code,
          mill_type: stands[idx].mill_type || DEFAULT_MILL_TYPE_BY_CODE[code],
          arrangement_type: arrangementVal,
        };
      }
    } else if (arrangementVal) {
      stands.push({
        stand_code: code,
        mill_type: DEFAULT_MILL_TYPE_BY_CODE[code],
        arrangement_type: arrangementVal,
      });
    }
    setData({ ...data, stands });
  };

  const fcEntry = getStandEntry('FC');

  return (
    <div className="overflow-x-auto rounded-xl border border-gray-300">
      <table className="min-w-full divide-y divide-gray-300 text-xs">
        <thead className="bg-gray-50">
          {/* Row 1 of Rolling Mill Table in Image */}
          <tr>
            <th className="px-3 py-2 text-left font-bold text-gray-800 border-r border-gray-300 min-w-[210px]">
              <div className="flex items-center gap-2">
                <span className="shrink-0">Total Stands:</span>
                <input
                  type="number"
                  min={0}
                  value={data.total_stands || ''}
                  onChange={(e) => setData({ ...data, total_stands: parseInt(e.target.value, 10) || 0 })}
                  placeholder="0"
                  className="w-20 rounded border border-gray-300 bg-white px-2 py-1 text-xs font-semibold text-gray-900 focus:border-orange-500 focus:outline-none"
                />
              </div>
            </th>
            <th className="px-2 py-2 text-center font-bold text-gray-800 border-r border-gray-300 min-w-[115px]">
              Fully Continuous
            </th>
            <th colSpan={3} className="px-2 py-2 text-center font-bold text-gray-800 border-r border-gray-300">
              Roughing Mill
            </th>
            <th colSpan={3} className="px-2 py-2 text-center font-bold text-gray-800 border-r border-gray-300">
              Intermediate Mill
            </th>
            <th colSpan={3} className="px-2 py-2 text-center font-bold text-gray-800">
              Finishing Mill
            </th>
          </tr>
          {/* Row 2 of Rolling Mill Table in Image */}
          <tr className="bg-gray-100/80 border-t border-gray-300">
            <th className="px-3 py-2 text-left font-bold text-gray-800 border-r border-gray-300">
              Types of Mill/Stand Arrangement
            </th>
            <th className="px-2 py-2 text-center font-semibold text-gray-500 border-r border-gray-300">
              &nbsp;
            </th>
            {STAND_CODES_ORDERED.map((code) => (
              <th
                key={code}
                className="px-2 py-2 text-center font-bold text-gray-800 border-r border-gray-300 last:border-r-0 min-w-[85px]"
              >
                {code.slice(0, 2)} {code.slice(2)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-300">
          {/* Row 3 of Rolling Mill Table in Image: Repeater-R/Continuous-C /Fully Continuous-FC */}
          <tr>
            <td className="px-3 py-2.5 font-semibold text-gray-800 bg-gray-50/60 border-r border-gray-300 leading-tight">
              Repeater-R/Continuous-C
              <br />
              /Fully Continuous-FC
            </td>
            <td className="p-1.5 border-r border-gray-300">
              <select
                value={fcEntry?.arrangement_type || ''}
                onChange={(e) => setArrangementForStand('FC', e.target.value)}
                className="w-full rounded border border-gray-300 bg-white p-1.5 text-xs focus:border-orange-500 focus:outline-none"
              >
                <option value="">—</option>
                <option value="Repeater (R)">Repeater (R)</option>
                <option value="Continuous (C)">Continuous (C)</option>
                <option value="Fully Continuous (FC)">Fully Continuous (FC)</option>
              </select>
            </td>
            {STAND_CODES_ORDERED.map((code) => {
              const entry = getStandEntry(code);
              return (
                <td key={code} className="p-1.5 border-r border-gray-300 last:border-r-0">
                  <select
                    value={entry?.arrangement_type || ''}
                    onChange={(e) => setArrangementForStand(code, e.target.value)}
                    className="w-full rounded border border-gray-300 bg-white p-1.5 text-xs focus:border-orange-500 focus:outline-none"
                  >
                    <option value="">—</option>
                    <option value="Repeater (R)">Repeater (R)</option>
                    <option value="Continuous (C)">Continuous (C)</option>
                    <option value="Fully Continuous (FC)">Fully Continuous (FC)</option>
                  </select>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const PRODUCT_ROWS_SPEC = [
  { key: 'product_name', label: 'Product Name', required: true, placeholder: 'e.g. CNC Tool' },
  { key: 'no_of_item', label: 'No. of Item/Specify Individual', placeholder: 'e.g. Details are Mentioned / 2' },
  { key: 'detailed_specifications', label: 'Detailed Specifications', placeholder: 'e.g. in Picture.' },
  { key: 'required_model_number', label: 'Required Model Number', placeholder: 'Required Model Number' },
  { key: 'picture_name_plate', label: 'Picture/Name Plate', placeholder: 'e.g. Model Machine D500' },
  { key: 'quantity', label: 'Quantity', placeholder: 'e.g. Total 59 Items' },
  { key: 'application_usage', label: 'Application & Usage', placeholder: 'e.g. Workshop' },
  { key: 'installed_location', label: 'Installed Location', placeholder: 'e.g. CNC Machine' },
  { key: 'required_brand', label: 'Required Brand (If Suggested)', placeholder: 'e.g. Suggest By Unison.' },
  { key: 'new_replacement', label: 'New/Replacement', isSelect: true },
  { key: 'drawing', label: 'Drawing', placeholder: 'Yes / No / —' },
  { key: 'layout', label: 'Layout', placeholder: 'e.g. N/A' },
  { key: 'existing_brand_or_model', label: 'Existing Brand or Model', placeholder: 'Existing Brand or Model' },
] as const;

const EMPTY_PRODUCT = () => ({
  product_name: '',
  department: '',
  remarks: '',
  no_of_item: '',
  detailed_specifications: '',
  required_model_number: '',
  picture_name_plate: '',
  quantity: '',
  application_usage: '',
  installed_location: '',
  required_brand: '',
  new_replacement: 'New',
  drawing: '',
  layout: '',
  existing_brand_or_model: '',
});

function Step8Products({ data, setData }: any) {
  const addProduct = () => setData([...data, EMPTY_PRODUCT()]);
  const remove = (idx: number) => setData(data.filter((_: any, i: number) => i !== idx));
  const update = (idx: number, field: string, val: string) => {
    const arr = [...data];
    arr[idx] = { ...arr[idx], [field]: val };
    setData(arr);
  };

  const getRemarkLines = (remarksStr: string): string[] => {
    const lines = (remarksStr || '').split('\n');
    while (lines.length < PRODUCT_ROWS_SPEC.length) {
      lines.push('');
    }
    return lines;
  };

  const updateRemarkLine = (prodIdx: number, rowIdx: number, val: string) => {
    const lines = getRemarkLines(data[prodIdx]?.remarks || '');
    lines[rowIdx] = val;
    // Trim trailing empty strings only when all empty
    const hasContent = lines.some((l) => l.trim() !== '');
    update(prodIdx, 'remarks', hasContent ? lines.join('\n') : '');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap justify-between items-center gap-2 border-b border-gray-100 pb-2">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Product Details{' '}
            <span className="text-sm font-medium italic text-gray-600">
              (Completion of all fields is required)
            </span>
          </h2>
        </div>
        <button
          type="button"
          onClick={addProduct}
          className="text-sm border border-orange-200 bg-orange-50 px-3.5 py-1.5 rounded-lg font-semibold text-orange-700 hover:bg-orange-100 transition-colors"
        >
          + Add Product
        </button>
      </div>

      {data.length === 0 && (
        <p className="text-sm text-gray-500 italic p-4 bg-gray-50 border border-gray-100 rounded-lg">
          No products added yet. Click &quot;+ Add Product&quot; to add product specifications.
        </p>
      )}

      {data.map((p: any, i: number) => {
        const remarkLines = getRemarkLines(p.remarks || '');
        return (
          <div key={i} className="border border-gray-300 rounded-xl bg-white overflow-hidden shadow-sm">
            <div className="flex items-center justify-between px-4 py-2.5 bg-gray-50 border-b border-gray-300">
              <span className="text-sm font-bold text-gray-800">
                Product #{i + 1} {p.product_ref_id ? `(${p.product_ref_id})` : ''}
              </span>
              <button
                type="button"
                onClick={() => remove(i)}
                className="text-red-500 hover:text-red-700 text-xs font-semibold"
              >
                Remove Product
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="min-w-[600px] w-full divide-y divide-gray-300 text-sm">
                <thead className="bg-gray-100">
                  <tr>
                    <th className="px-4 py-2.5 text-center text-xs font-bold text-gray-800 uppercase w-[28%] border-r border-gray-300">
                      Description
                    </th>
                    <th className="px-4 py-2 text-center text-xs font-bold text-gray-800 uppercase w-[36%] border-r border-gray-300">
                      <div className="flex items-center justify-center gap-2">
                        <span className="shrink-0">Department</span>
                        <input
                          value={p.department || ''}
                          onChange={(e) => update(i, 'department', e.target.value)}
                          placeholder="(Optional Dept.)"
                          className="w-40 rounded border border-gray-300 bg-white px-2 py-1 text-xs font-normal text-gray-900 focus:border-orange-500 focus:outline-none"
                        />
                      </div>
                    </th>
                    <th className="px-4 py-2.5 text-center text-xs font-bold text-gray-800 uppercase w-[36%]">
                      Remarks
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-300 bg-white">
                  {PRODUCT_ROWS_SPEC.map((rowSpec, rIdx) => (
                    <tr key={rowSpec.key} className="hover:bg-gray-50/40">
                      <td className="px-3 py-2 text-center font-medium text-gray-800 bg-gray-50/70 border-r border-gray-300 text-xs sm:text-sm">
                        {rowSpec.label}
                        {'required' in rowSpec && rowSpec.required ? (
                          <span className="text-red-500 ml-0.5">*</span>
                        ) : null}
                      </td>
                      <td className="p-1.5 border-r border-gray-300">
                        {'isSelect' in rowSpec && rowSpec.isSelect ? (
                          <select
                            value={p[rowSpec.key] || 'New'}
                            onChange={(e) => update(i, rowSpec.key, e.target.value)}
                            className={inputClass}
                          >
                            <option value="New">New</option>
                            <option value="Replacement">Replacement</option>
                          </select>
                        ) : (
                          <input
                            required={'required' in rowSpec ? rowSpec.required : false}
                            value={p[rowSpec.key] ?? ''}
                            onChange={(e) => update(i, rowSpec.key, e.target.value)}
                            placeholder={'placeholder' in rowSpec ? rowSpec.placeholder : ''}
                            className={inputClass}
                          />
                        )}
                      </td>
                      <td className="p-1.5">
                        <input
                          value={remarkLines[rIdx] || ''}
                          onChange={(e) => updateRemarkLine(i, rIdx, e.target.value)}
                          placeholder={
                            rIdx === 1
                              ? 'e.g. 3mm Rod Holder (2 pcs)'
                              : rIdx === 2
                              ? 'e.g. 3mm Rod Carbide (5 pcs)'
                              : 'Remarks...'
                          }
                          className={inputClass}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function Step9Extra({ instructions, setInstructions, signatures, setSignatures }: any) {
  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Special Instructions</h2>
        <textarea value={instructions} onChange={e=>setInstructions(e.target.value)} className={inputClass} rows={4} placeholder="Any special instructions..." />
      </div>
      <div>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Signatures (Names)</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Unisons Sales Rep</label><input value={signatures.unisons_sales_rep} onChange={e=>setSignatures({...signatures,unisons_sales_rep:e.target.value})} className={inputClass} /></div>
          <div><label className="block text-sm font-medium text-gray-700 mb-1">Customer Signature</label><input value={signatures.customer_signature} onChange={e=>setSignatures({...signatures,customer_signature:e.target.value})} className={inputClass} /></div>
        </div>
      </div>
    </div>
  );
}

const ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp', '.doc', '.docx', '.ppt', '.pptx', '.pdf'];

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx >= 0 ? name.slice(idx).toLowerCase() : '';
}

function FileTypeBadge({ filename }: { filename: string }) {
  const ext = getFileExtension(filename).replace('.', '').toUpperCase() || 'FILE';
  let badgeClass = 'bg-gray-100 text-gray-700 border-gray-200';
  if (['PNG', 'JPG', 'JPEG', 'WEBP'].includes(ext)) {
    badgeClass = 'bg-blue-50 text-blue-700 border-blue-200';
  } else if (ext === 'PDF') {
    badgeClass = 'bg-red-50 text-red-700 border-red-200';
  } else if (['DOC', 'DOCX'].includes(ext)) {
    badgeClass = 'bg-indigo-50 text-indigo-700 border-indigo-200';
  } else if (['PPT', 'PPTX'].includes(ext)) {
    badgeClass = 'bg-orange-50 text-orange-700 border-orange-200';
  }

  return (
    <span
      className={`inline-flex items-center justify-center w-11 h-9 rounded-lg border text-[11px] font-bold tracking-tight shrink-0 ${badgeClass}`}
    >
      {ext}
    </span>
  );
}

function Step10Attachments({
  files,
  setFiles,
  existingAttachments,
  setExistingAttachments,
  inquiryId,
  onError,
}: any) {
  const [isDragging, setIsDragging] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const handleSelectedFiles = async (incoming: FileList | File[]) => {
    const validFiles: File[] = [];
    const invalidNames: string[] = [];

    Array.from(incoming).forEach((file) => {
      const ext = getFileExtension(file.name);
      if (ALLOWED_EXTENSIONS.includes(ext)) {
        validFiles.push(file);
      } else {
        invalidNames.push(file.name);
      }
    });

    if (invalidNames.length > 0) {
      onError(
        `Unsupported file type: ${invalidNames.join(', ')}. Allowed: ${ALLOWED_EXTENSIONS.join(', ')}`
      );
    }

    if (validFiles.length > 0) {
      setCompressing(true);
      try {
        // Automatically compress machinery/nameplate photos or image drawings (JPG/PNG/WEBP) client-side (~300-500 KB)
        const processedFiles = await compressAttachmentFiles(validFiles);
        setFiles((prev: File[]) => [...prev, ...processedFiles]);
      } finally {
        setCompressing(false);
      }
    }
  };

  const removeFile = (index: number) => {
    setFiles((prev: File[]) => prev.filter((_, i) => i !== index));
  };

  const handleRemoveExisting = async (attId: number) => {
    if (!inquiryId) return;
    try {
      await deleteInquiryAttachment(inquiryId, attId);
      setExistingAttachments((prev: any[]) => prev.filter((a) => a.id !== attId));
    } catch (err: any) {
      onError(err.message || 'Failed to delete attachment');
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-bold text-gray-900">Drawings &amp; Attachments (Optional)</h2>
        <p className="text-xs text-gray-500 mt-1">
          Upload technical drawings, equipment layouts, or reference documents (.png, .jpg, .jpeg, .doc, .docx, .ppt, .pptx, .pdf)
        </p>
      </div>

      {/* Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setIsDragging(false);
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleSelectedFiles(e.dataTransfer.files);
          }
        }}
        onClick={() => fileInputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
          isDragging
            ? 'border-orange-500 bg-orange-50/70'
            : 'border-gray-300 bg-gray-50/60 hover:border-orange-400 hover:bg-orange-50/30'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".png,.jpg,.jpeg,.webp,.doc,.docx,.ppt,.pptx,.pdf"
          onChange={(e) => {
            if (e.target.files && e.target.files.length > 0) {
              handleSelectedFiles(e.target.files);
              e.target.value = '';
            }
          }}
          className="hidden"
        />
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-orange-100 text-orange-600 mb-3">
          <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12"
            />
          </svg>
        </div>
        <p className="text-sm font-semibold text-gray-800">
          {compressing ? (
            <span className="text-orange-600">Compressing attached image drawings…</span>
          ) : (
            <>
              Drag &amp; drop files here, or <span className="text-orange-600 underline">click to browse</span>
            </>
          )}
        </p>
        <p className="mt-1 text-xs text-gray-500">
          Supported formats: PNG, JPG, JPEG, WEBP, DOC, DOCX, PPT, PPTX, PDF (Images auto-compressed to ~300–500 KB)
        </p>
      </div>

      {/* Existing Attachments (when editing an inquiry) */}
      {existingAttachments?.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Previously Uploaded Files ({existingAttachments.length})
          </p>
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white overflow-hidden">
            {existingAttachments.map((att: any) => (
              <li key={att.id} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50">
                <div className="flex items-center gap-3 min-w-0">
                  <FileTypeBadge filename={att.original_name} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{att.original_name}</p>
                    <p className="text-xs text-gray-500">{formatFileSize(att.file_size)}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {inquiryId && (
                    <a
                      href={getInquiryAttachmentUrl(inquiryId, att.id, true)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-semibold text-orange-600 hover:text-orange-700 px-2 py-1"
                    >
                      Open
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRemoveExisting(att.id)}
                    title="Remove file"
                    className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors"
                  >
                    ✕
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Selected Files List before submission */}
      {files.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
            Selected Files ({files.length})
          </p>
          <ul className="divide-y divide-gray-200 rounded-xl border border-gray-200 bg-white overflow-hidden">
            {files.map((file: File, index: number) => (
              <li
                key={`${file.name}-${index}`}
                className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-gray-50"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <FileTypeBadge filename={file.name} />
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-gray-900 truncate">{file.name}</p>
                    <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => removeFile(index)}
                  title="Remove file"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-red-50 hover:text-red-600 hover:border-red-200 transition-colors shrink-0"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
