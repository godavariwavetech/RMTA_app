import React, { useState } from 'react';
import { useScreenBack } from '../../../utils/screenBack';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TouchableOpacity,
  StatusBar,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import ViewableImage from '../../../Components/ViewableImage';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  widthPercentageToDP as wp,
  heightPercentageToDP as hp,
} from '../../../utils/responsive';
import { useSelector, useDispatch } from 'react-redux';

import { Colors } from '../../../Constants/Colors';
import { ENDPOINTS } from '../../../Constants/config';
import { postJson } from '../../../redux/slices/authSlice';
import { updateSaleDraft, resetSaleDraft } from '../../../redux/slices/saleSlice';
import { sanitizeAmount, useFieldNav, FieldNavBar } from '../../../Components/FieldNav';
import StepNav from '../../../Components/StepNav';
import {
  ACCESSORY_PRESETS,
  accessoriesSummary,
  accessoriesTotal,
  accessoryLineTotal,
  cleanAccessories,
  formatRupees,
} from '../../../utils/saleAccessories';

let accessoryKeySeed = 0;
const newAccessory = (name = '') => ({
  key: `acc-${Date.now()}-${accessoryKeySeed++}`,
  name,
  qty: 1,
  price: '',
});

export default function SaleEntryStep3({ onNavigate, buyerData, deviceData }) {
  const nav = useFieldNav();
  const [tried, setTried] = useState(false);
  const dispatch = useDispatch();
  const user = useSelector(state => state.auth.user) || {};
  // Fall back to the Redux draft when buyerData/deviceData weren't passed in
  // nav params (e.g. navigating back from step 4, which doesn't re-send them).
  const draft = useSelector(state => state.sale.draft) || {};
  const buyer = buyerData || draft.buyer || {};
  // Chosen on step 2: selling only chargers/covers/etc., no phone.
  const accessoriesOnly = !!draft.accessoriesOnly;
  const device = accessoriesOnly ? {} : deviceData || draft.device || {};
  const draftSale = draft.sale || {};
  const [submitting, setSubmitting] = useState(false);
  const [formData, setFormData] = useState({
    salePrice: draftSale.salePrice || '',
    paymentMode: draftSale.paymentMode || 'cash', // 'cash', 'upi', 'bank'
    transactionId: draftSale.transactionId || '',
    warranty: draftSale.warranty || '',
    accessories:
      Array.isArray(draftSale.accessories) && draftSale.accessories.length
        ? draftSale.accessories
        : accessoriesOnly
        ? [newAccessory('')]
        : [],
  });

  const updateAccessories = fn =>
    setFormData(prev => ({ ...prev, accessories: fn(prev.accessories || []) }));
  const addAccessory = name => updateAccessories(list => [...list, newAccessory(name)]);
  const removeAccessory = key => updateAccessories(list => list.filter(a => a.key !== key));
  const changeAccessory = (key, field, value) =>
    updateAccessories(list => list.map(a => (a.key === key ? { ...a, [field]: value } : a)));
  const changeAccessoryQty = (key, delta) =>
    updateAccessories(list =>
      list.map(a => (a.key === key ? { ...a, qty: Math.max(1, (Number(a.qty) || 1) + delta) } : a)),
    );

  const devicePrice = accessoriesOnly ? 0 : Number(formData.salePrice) || 0;
  const accTotal = accessoriesTotal(formData.accessories);
  const grandTotal = devicePrice + accTotal;

  const handleInputChange = (field, value) => {
    setFormData(prev => ({
      ...prev,
      [field]: value,
    }));
  };

  const handlePaymentModeChange = (mode) => {
    setFormData(prev => ({
      ...prev,
      paymentMode: mode,
    }));
    // Clear transaction ID when switching to cash
    if (mode === 'cash') {
      setFormData(prev => ({
        ...prev,
        transactionId: '',
      }));
    }
  };

  const handleCreateInvoice = async () => {
    if (!onNavigate || submitting) return;
    setTried(true);
    dispatch(updateSaleDraft({ sale: formData }));

    // Half-filled accessory rows (no name or no price) would silently drop off
    // the invoice — make the user finish or remove them instead.
    const incomplete = (formData.accessories || []).some(
      a => !String(a.name || '').trim() || !(Number(a.price) > 0),
    );
    if (incomplete) {
      Alert.alert('Accessory details missing', 'Enter a name and price for each accessory, or remove it.');
      return;
    }
    const accessories = cleanAccessories(formData.accessories);
    if (accessoriesOnly && accessories.length === 0) {
      Alert.alert('No items added', 'Add at least one accessory to sell.');
      return;
    }
    const accSummary = accessoriesSummary(accessories);
    // Accessories are also written into the sale notes so they show up in
    // sale history / transaction details even if the server doesn't store the
    // separate accessories fields.
    const notes = [formData.warranty, accSummary && `Accessories: ${accSummary}`]
      .filter(Boolean)
      .join('\n');
    const saleData = {
      ...formData,
      accessories,
      accessoriesOnly,
      salePrice: accessoriesOnly ? '' : formData.salePrice,
      devicePrice: String(devicePrice),
      accessoriesTotal: String(accTotal),
      totalAmount: String(grandTotal),
    };

    // deviceData.id is the purchase/inventory record's id (from
    // inventory_list / search_purchase), used here as purchase_id.
    const payload = {
      member_id: user.member_id,
      // No inventory phone on an accessories-only sale.
      purchase_id: accessoriesOnly ? null : device?.id,
      sale_type: accessoriesOnly ? 'accessories' : 'device',
      buyer_id: buyer?.customer_id,
      // sale_price is the full amount collected (device + accessories).
      sale_price: String(grandTotal || 0),
      device_price: String(devicePrice),
      accessories: accessories.map(a => ({
        name: a.name,
        quantity: a.qty,
        unit_price: String(Number(a.price) || 0),
        total: String(accessoryLineTotal(a)),
      })),
      accessories_total: String(accTotal),
      payment_mode: formData.paymentMode || 'cash',
      warranty_notes: notes || null,
    };
    console.log(
      `[Sale][Step3] create_sale_sheets POST ${ENDPOINTS.CREATE_SALE} payload →`,
      payload,
    );
    setSubmitting(true);
    try {
      const { response, data } = await postJson(ENDPOINTS.CREATE_SALE, payload);
      console.log(
        `[Sale][Step3] create_sale_sheets response → HTTP ${response.status}`,
        data,
      );
      setSubmitting(false);
      if (!response.ok || (data && data.success === false)) {
        Alert.alert('Could not complete sale', (data && data.message) || 'Please try again.');
        return;
      }
      dispatch(resetSaleDraft());
      onNavigate('saleEntryStep4', {
        buyerData: buyer,
        deviceData: device,
        saleData,
        sale: data.data,
      });
    } catch (err) {
      setSubmitting(false);
      Alert.alert('Could not complete sale', err.message);
    }
  };

  // Android system back runs the same save-draft-then-go-back as the Back button.
  useScreenBack(() => handleBackPress());
  const handleBackPress = () => {
    dispatch(updateSaleDraft({ sale: formData }));
    if (onNavigate) {
      onNavigate('goBack');
    }
  };

  const completedSteps = 3;
  const deviceTitle = `${device.brand || 'Device'} ${device.model || ''}`;
  const deviceSubtitle = `${device.storage || ''} - ${device.color || ''}`;
  const deviceImei = device.imei || '';

  return (
    <>
      <StatusBar
        backgroundColor={Colors.primary}
        barStyle="light-content"
        translucent={true}
      />
      <SafeAreaView style={styles.container}>
        {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
              <Text style={styles.backButtonText}>‹</Text>
            </TouchableOpacity>
            <Text style={styles.headerTitle}>Sale Details</Text>
            <View style={styles.placeholderButton} />
          </View>
        <ScrollView showsVerticalScrollIndicator={false}>


          {/* Step Indicator */}
          <View style={styles.stepIndicator}>
            <Text style={styles.stepText}>STEP {completedSteps} OF 6 · DETAILS</Text>
          </View>

          {/* Progress Bar */}
          <View style={styles.progressBarContainer}>
            <View style={[styles.progressBar, { width: '50%' }]} />
          </View>

          {/* Form Content */}
          <View style={styles.content}>
            {!accessoriesOnly && (
            <>
            {/* Device Summary Card */}
            <View style={styles.deviceCard}>
              <ViewableImage
                source={device.deviceImage}
                style={styles.deviceImage}
              />
              <View style={styles.deviceInfo}>
                <Text style={styles.deviceTitle}>{deviceTitle}</Text>
                <Text style={styles.deviceSubtitle}>{deviceSubtitle}</Text>
                <Text style={styles.deviceImei}>IMEI {deviceImei}</Text>
              </View>
            </View>

            {/* Sale Price Field */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>
                Device Sale Price {/* <Text style={styles.required}>*</Text> */}
              </Text>
              <View style={[styles.priceInputContainer, tried && !(Number(formData.salePrice) > 0) && styles.inputError]}>
                <Text style={styles.currencySymbol}>₹</Text>
                <TextInput {...nav.props(0)}
                  style={styles.priceInput}
                  placeholder="21,000"
                  placeholderTextColor="#9CA3AF"
                  value={formData.salePrice}
                  onChangeText={(value) => handleInputChange('salePrice', sanitizeAmount(value))}
                  keyboardType="decimal-pad"
                />
              </View>
            </View>
            </>
            )}

            {/* Accessories sold with the device, or on their own */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>
                {accessoriesOnly ? 'Accessories' : 'Accessories (optional)'}
              </Text>
              <View style={styles.chipRow}>
                {ACCESSORY_PRESETS.map(name => (
                  <TouchableOpacity key={name} style={styles.chip} onPress={() => addAccessory(name)}>
                    <Text style={styles.chipText}>+ {name}</Text>
                  </TouchableOpacity>
                ))}
                <TouchableOpacity style={styles.chip} onPress={() => addAccessory('')}>
                  <Text style={styles.chipText}>+ Other</Text>
                </TouchableOpacity>
              </View>

              {(formData.accessories || []).map((acc, idx) => {
                const nameMissing = tried && !String(acc.name || '').trim();
                const priceMissing = tried && !(Number(acc.price) > 0);
                return (
                  <View key={acc.key} style={styles.accessoryCard}>
                    <View style={styles.accessoryTopRow}>
                      <TextInput {...nav.props(10 + idx * 2)}
                        style={[styles.input, styles.accessoryName, nameMissing && styles.inputError]}
                        placeholder="Item name"
                        placeholderTextColor="#9CA3AF"
                        value={acc.name}
                        onChangeText={v => changeAccessory(acc.key, 'name', v)}
                      />
                      <TouchableOpacity onPress={() => removeAccessory(acc.key)} style={styles.removeButton}>
                        <Text style={styles.removeButtonText}>✕</Text>
                      </TouchableOpacity>
                    </View>
                    <View style={styles.accessoryBottomRow}>
                      <View style={styles.qtyStepper}>
                        <TouchableOpacity onPress={() => changeAccessoryQty(acc.key, -1)} style={styles.qtyButton}>
                          <Text style={styles.qtyButtonText}>−</Text>
                        </TouchableOpacity>
                        <Text style={styles.qtyValue}>{acc.qty}</Text>
                        <TouchableOpacity onPress={() => changeAccessoryQty(acc.key, 1)} style={styles.qtyButton}>
                          <Text style={styles.qtyButtonText}>+</Text>
                        </TouchableOpacity>
                      </View>
                      <View style={[styles.priceInputContainer, styles.accessoryPrice, priceMissing && styles.inputError]}>
                        <Text style={styles.currencySymbolSmall}>₹</Text>
                        <TextInput {...nav.props(11 + idx * 2)}
                          style={styles.priceInput}
                          placeholder="Price each"
                          placeholderTextColor="#9CA3AF"
                          value={String(acc.price)}
                          onChangeText={v => changeAccessory(acc.key, 'price', sanitizeAmount(v))}
                          keyboardType="decimal-pad"
                        />
                      </View>
                    </View>
                    {acc.qty > 1 && Number(acc.price) > 0 ? (
                      <Text style={styles.accessoryLineTotal}>
                        {acc.qty} × {formatRupees(acc.price)} = {formatRupees(accessoryLineTotal(acc))}
                      </Text>
                    ) : null}
                  </View>
                );
              })}
            </View>

            {/* Totals */}
            {(formData.accessories || []).length > 0 && (
              <View style={styles.totalsCard}>
                {!accessoriesOnly && (
                  <>
                    <View style={styles.totalsRow}>
                      <Text style={styles.totalsLabel}>Device</Text>
                      <Text style={styles.totalsValue}>{formatRupees(devicePrice)}</Text>
                    </View>
                    <View style={styles.totalsRow}>
                      <Text style={styles.totalsLabel}>Accessories</Text>
                      <Text style={styles.totalsValue}>{formatRupees(accTotal)}</Text>
                    </View>
                  </>
                )}
                <View style={[styles.totalsRow, styles.totalsGrandRow]}>
                  <Text style={styles.totalsGrandLabel}>Total</Text>
                  <Text style={styles.totalsGrandValue}>{formatRupees(grandTotal)}</Text>
                </View>
              </View>
            )}

            {/* Payment Mode Selection */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>
                Payment Mode {/* <Text style={styles.required}>*</Text> */}
              </Text>
              <View style={styles.paymentModeContainer}>
                <TouchableOpacity
                  style={[
                    styles.paymentModeButton,
                    formData.paymentMode === 'cash' && styles.paymentModeButtonActive,
                  ]}
                  onPress={() => handlePaymentModeChange('cash')}
                >
                  <Text
                    style={[
                      styles.paymentModeText,
                      formData.paymentMode === 'cash' && styles.paymentModeTextActive,
                    ]}
                  >
                    Cash
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.paymentModeButton,
                    formData.paymentMode === 'upi' && styles.paymentModeButtonActive,
                  ]}
                  onPress={() => handlePaymentModeChange('upi')}
                >
                  <Text
                    style={[
                      styles.paymentModeText,
                      formData.paymentMode === 'upi' && styles.paymentModeTextActive,
                    ]}
                  >
                    UPI
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.paymentModeButton,
                    formData.paymentMode === 'bank' && styles.paymentModeButtonActive,
                  ]}
                  onPress={() => handlePaymentModeChange('bank')}
                >
                  <Text
                    style={[
                      styles.paymentModeText,
                      formData.paymentMode === 'bank' && styles.paymentModeTextActive,
                    ]}
                  >
                    Bank transfer
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Transaction ID Field - Show only for UPI and Bank */}
            {(formData.paymentMode === 'upi' || formData.paymentMode === 'bank') && (
              <View style={styles.formGroup}>
                <Text style={styles.label}>
                  Transaction ID {/* <Text style={styles.required}>*</Text> */}
                </Text>
                <TextInput {...nav.props(1)}
                  style={[styles.input, tried && !String(formData.transactionId || '').trim() && styles.inputError]}
                  placeholder={formData.paymentMode === 'upi' ? 'UPI Transaction ID' : 'Bank Reference Number'}
                  placeholderTextColor="#9CA3AF"
                  value={formData.transactionId}
                  onChangeText={(value) => handleInputChange('transactionId', value)}
                />
              </View>
            )}

            {/* Optional for Cash Message */}
            {/* {formData.paymentMode === 'cash' && (
              <View style={styles.infoContainer}>
                <Text style={styles.infoText}>Optional for cash</Text>
              </View>
            )} */}

            {/* Warranty / Sale Notes Field */}
            <View style={styles.formGroup}>
              <Text style={styles.label}>Warranty / sale notes</Text>
              <TextInput {...nav.props(2)}
                style={[
                  styles.input,
                  styles.textArea,
                ]}
                placeholder="e.g., 7-day service support, 1-year warranty, etc."
                placeholderTextColor="#9CA3AF"
                value={formData.warranty}
                onChangeText={(value) => handleInputChange('warranty', value)}
                multiline={true}
                numberOfLines={4}
                textAlignVertical="top"
              />
            </View>

            <View style={styles.bottomSpacer} />
          </View>
        </ScrollView>

        {/* Create Invoice Button */}
        <View style={styles.buttonContainer}>
          <StepNav onPrev={handleBackPress}>
          <TouchableOpacity
            style={[
              styles.createInvoiceButton,
              submitting && styles.createInvoiceButtonDisabled,
            ]}
            onPress={handleCreateInvoice}
            disabled={submitting}
          >
            {submitting ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.createInvoiceButtonText}>Create invoice</Text>
            )}
          </TouchableOpacity>
          </StepNav>
        </View>
      <FieldNavBar nav={nav} />
      </SafeAreaView>
    </>
  );
}

const styles = StyleSheet.create({
  inputError: {
    borderColor: '#EF4444',
  },
  container: {
    flex: 1,
    backgroundColor: '#F7F9FC',
    flexDirection: 'column',
  },
  header: {
    paddingHorizontal: wp('4%'),
    paddingVertical: hp('1.5%'),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
  },
  backButton: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: wp('4%'),
    paddingVertical: wp('0%'),
    padding: 8,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e9e9e9ff',
    borderRadius: wp('4%'),
  },
  backButtonText: {
    fontSize: wp('10%'),
    color: Colors.primary,
    fontWeight: '300',
    includeFontPadding: false,
    textAlign: 'center',
    textAlignVertical: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1F2937',
    flex: 1,
    textAlign: 'center',
  },
  placeholderButton: {
    width: 44,
  },
  stepIndicator: {
    paddingHorizontal: wp('5%'),
    paddingVertical: hp('2%'),
  },
  stepText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#2F5DDC',
    letterSpacing: 0.5,
  },
  progressBarContainer: {
    height: 4,
    backgroundColor: '#E5E7EB',
    marginHorizontal: wp('5%'),
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: hp('2%'),
  },
  progressBar: {
    height: '100%',
    backgroundColor: '#2F5DDC',
    borderRadius: 2,
  },
  content: {
    flex: 1,
    paddingHorizontal: wp('5%'),
    paddingVertical: hp('2%'),
  },
  deviceCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: wp('2.5%'),
    padding: wp('4%'),
    marginBottom: hp('2.5%'),
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  deviceImage: {
    width: wp('26%'),
    height: wp('14%'),
    resizeMode: 'contain',
    // marginRight: wp('3%'),
  },
  deviceInfo: {
    flex: 1,
  },
  deviceTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1F2937',
    marginBottom: hp('0.3%'),
  },
  deviceSubtitle: {
    fontSize: 12,
    color: '#6B7280',
    marginBottom: hp('0.2%'),
  },
  deviceImei: {
    fontSize: 11,
    color: '#9CA3AF',
  },
  formGroup: {
    marginBottom: hp('2%'),
  },
  label: {
    fontSize: wp('3.5%'),
    fontWeight: '500',
    color: '#374151',
    marginBottom: hp('0.8%'),
  },
  required: {
    color: '#EF4444',
  },
  priceInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: wp('2.5%'),
    paddingHorizontal: wp('4%'),
  },
  currencySymbol: {
    fontSize: wp('5%'),
    fontWeight: '600',
    color: '#1F2937',
    marginRight: wp('2%'),
  },
  priceInput: {
    flex: 1,
    paddingVertical: hp('1.5%'),
    fontSize: wp('3.5%'),
    color: '#1F2937',
  },
  input: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: wp('2.5%'),
    paddingHorizontal: wp('4%'),
    paddingVertical: hp('1.5%'),
    fontSize: wp('3.5%'),
    color: '#1F2937',
  },
  textArea: {
    paddingVertical: hp('1.2%'),
    minHeight: hp('12%'),
  },
  paymentModeContainer: {
    flexDirection: 'row',
    gap: wp('3%'),
  },
  paymentModeButton: {
    flex: 1,
    paddingVertical: hp('1.5%'),
    paddingHorizontal: wp('3%'),
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: wp('2.5%'),
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
  },
  paymentModeButtonActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  paymentModeText: {
    fontSize: wp('3.2%'),
    fontWeight: '600',
    color: '#374151',
    textAlign: 'center',
  },
  paymentModeTextActive: {
    color: '#FFFFFF',
  },
  infoContainer: {
    backgroundColor: '#F0F9FF',
    borderRadius: wp('2.5%'),
    paddingHorizontal: wp('4%'),
    paddingVertical: hp('1%'),
    marginBottom: hp('2%'),
    borderLeftWidth: 4,
    borderLeftColor: Colors.primary,
  },
  infoText: {
    fontSize: wp('3%'),
    color: '#0284C7',
    fontWeight: '500',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: wp('2%'),
    marginBottom: hp('0.5%'),
  },
  chip: {
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: wp('5%'),
    paddingHorizontal: wp('3%'),
    paddingVertical: hp('0.7%'),
    backgroundColor: '#FFFFFF',
  },
  chipText: {
    fontSize: wp('3.1%'),
    color: Colors.primary,
    fontWeight: '600',
  },
  accessoryCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: wp('2.5%'),
    padding: wp('3%'),
    marginTop: hp('1%'),
  },
  accessoryTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: hp('1%'),
  },
  accessoryName: {
    flex: 1,
  },
  removeButton: {
    marginLeft: wp('2%'),
    width: wp('9%'),
    height: wp('9%'),
    borderRadius: wp('4.5%'),
    backgroundColor: '#FEE2E2',
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeButtonText: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: wp('3.5%'),
  },
  accessoryBottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  qtyStepper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#D1D5DB',
    borderRadius: wp('2.5%'),
    backgroundColor: '#FFFFFF',
    marginRight: wp('3%'),
  },
  qtyButton: {
    paddingHorizontal: wp('3.5%'),
    paddingVertical: hp('1.2%'),
  },
  qtyButtonText: {
    fontSize: wp('4.5%'),
    color: Colors.primary,
    fontWeight: '700',
  },
  qtyValue: {
    minWidth: wp('6%'),
    textAlign: 'center',
    fontSize: wp('3.8%'),
    fontWeight: '600',
    color: '#1F2937',
  },
  accessoryPrice: {
    flex: 1,
  },
  currencySymbolSmall: {
    fontSize: wp('4%'),
    fontWeight: '600',
    color: '#1F2937',
    marginRight: wp('1.5%'),
  },
  accessoryLineTotal: {
    marginTop: hp('0.8%'),
    fontSize: wp('3%'),
    color: '#6B7280',
    textAlign: 'right',
  },
  totalsCard: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    borderRadius: wp('2.5%'),
    paddingHorizontal: wp('4%'),
    paddingVertical: hp('1%'),
    marginBottom: hp('2%'),
  },
  totalsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: hp('0.6%'),
  },
  totalsLabel: {
    fontSize: 13,
    color: '#6B7280',
  },
  totalsValue: {
    fontSize: 13,
    color: '#1F2937',
    fontWeight: '600',
  },
  totalsGrandRow: {
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    marginTop: hp('0.5%'),
    paddingTop: hp('1%'),
  },
  totalsGrandLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: '#1F2937',
  },
  totalsGrandValue: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.primary,
  },
  bottomSpacer: {
    height: hp('2%'),
  },
  buttonContainer: {
    paddingHorizontal: wp('5%'),
    paddingVertical: hp('2%'),
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
  },
  createInvoiceButton: {
    backgroundColor: '#2F5DDC',
    paddingVertical: hp('1.8%'),
    borderRadius: wp('3%'),
    justifyContent: 'center',
    alignItems: 'center',
  },
  createInvoiceButtonDisabled: {
    backgroundColor: '#D1D5DB',
  },
  createInvoiceButtonText: {
    fontSize: wp('4%'),
    fontWeight: '600',
    color: '#FFFFFF',
  },
});
