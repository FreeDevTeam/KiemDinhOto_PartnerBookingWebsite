import React, { useState, useEffect, useMemo } from 'react'
import { useHistory } from 'react-router-dom'
import moment from 'moment'
import { SHA256 } from 'crypto-js'
import { Form, Input, Button, Spin, Select as SelectAntd, Row, Col, Checkbox, Modal } from 'antd'
import { IconHelpText, IconHelpTextFill } from '../../assets/icons';

import BookingSuccess from './BookingSuccessModal'
// NOTE: Bắt buộc truyền prop `status` ('success'|'error'|'info') khi dùng PopupMessage để tránh vỡ giao diện theme BIDV.
import PopupMessage from './PopupMessage'
import { changeTime } from '../../helper/changeTime'
import { numberWithSeparator } from '../../helper/numberWithSeparator'
import { validatorPlateNumber, normalizePlate } from './../../helper/validatorPlateNumber'
import { optionServiceType, SCHEDULE_TITLE, SCHEDULE_TYPE_MINIAPP, SCHEDULE_TYPE_PARENT_SERVICE_TYPE, SERVICE_TYPE_PARENT_SERVICE_TYPE } from '../../constants/serviceOption'
import {
  PAYMENT_SUB_TYPE,
  PAYMENT_TYPE,
  PLATE_COLOR,
  STATION_TYPE_EXTERNAL,
  VEHICLE_SUB_CATEGORY,
  VEHICLE_SUB_TYPE,
  VIHCLE_CATEGORY_BUS,
  VIHCLE_CATEGORY_GROUP,
  VIHCLE_CATEGORY_MOOC,
  VIHCLE_CATEGORY_OTO,
  VIHCLE_CATEGORY_PICKUP,
  VIHCLE_CATEGORY_SPECIALIZED,
  VIHCLE_CATEGORY_TRUCK
} from '../../constants/global'
import BookingService, { fetchFullMetadataWithCache, fetchMetadataWithCache } from '../../services/addBookingService'
import { DATE_DISPLAY_FORMAT } from '../../constants/dateFormats'
import { isNewUITheme } from '../../constants/theme'

import BookingDatePicker from '../../components/BookingDatePicker'
import BookingHoursPicker from '../../components/BookingHoursPicker'
import { SCHEDULE_ERROR } from '../../constants/errorMessage'
import SystemConfigurationsService from '../../services/SystemConfigurationsService'
import MainLogo from '../../components/MainLogo'
import addKeyLocalStorage from '../../helper/localStorage'
import PaymentService from '../../services/paymentService'
import { getPrepaidRedirect } from '../../helper/orderPayment'
import { buildBookingDraft, getBookingDraftFromLocation, saveBookingDraftToHistory } from '../../helper/bookingDraft'
import BottomSheetSelect from '../../components/BottomSheetSelect'
import { useAppParamsContext } from '../../context/AppParamsContext'

const Gtel = window

// FUNC: Băm url để lấy các params trên url và trả về dạng mảng có object là key và value
export function getQueryParams(options = {}) {
  if (typeof window !== 'undefined' && window.location && window.location.search) {
    const params = new URLSearchParams(window.location.search)
    const result = {}
    for (const [key, value] of params.entries()) {
      result[key] = value
    }
    return result
  }
  return {}
}
// Tên dịch vụ kèm giá; servicePrice <= 0 (chưa niêm yết) thì chỉ hiện tên
const renderStationServiceLabel = (serviceName, servicePrice) => {
  const price = Number(servicePrice) || 0
  return (
    <div className="station-service-option">
      <span className="station-service-option-name">{serviceName}</span>
      {price > 0 && <span className="station-service-option-price">{numberWithSeparator(price, ',')}đ</span>}
    </div>
  )
}

const CustomSelect = ({ isNewUI, ...props }) => {
  if (isNewUI) {
    return <BottomSheetSelect {...props} />
  }
  return <SelectAntd {...props} />
}

function BookingPartnerForm({ form, setTabKey, zaloUserName, zaloUserPhone, gtelpayUser }) {
  const customStyles = {
    control: (base) => ({
      ...base,
      height: 48,
      minHeight: 35,
      fontSize: 14
    })
  }

  const SCHEDULE_BOOKING_TYPE = {
    SCHEDULE: 1,
    CONSULTANT: 2
  }



  // state dùng cho form
  const [scheduleCategory, setScheduleCategory] = useState(1)
  const [scheduleTypes, setScheduleTypes] = useState([])
  const [licensePlateColorList, setLicensePlateColorList] = useState(PLATE_COLOR)
  const [vehicleSubCategoryOptions, setVehicleSubCategoryOptions] = useState([])
  const [listStationArea, setListStationArea] = useState([])
  const [stationTypeOptions, setStationTypeOptions] = useState([])
  const defaultStationType =
    stationTypeOptions.find((item) => `${item?.label || ''}`.toLowerCase().includes('trung tâm đăng kiểm'))?.value ??
    stationTypeOptions?.[0]?.value ??
    0
  const [listStation, setListStation] = useState([])
  const [listBookingDate, setListBookingDate] = useState([])
  const [stationBookingConfig, setStationBookingConfig] = useState([])
  const [stationSelected, setStationSelected] = useState(null)
  const [isStationAreaLoading, setIsStationAreaLoading] = useState(false)
  const [isStationLoading, setIsStationLoading] = useState(false)
  const [isWorkdayLoading, setIsWorkdayLoading] = useState(false)
  const [workdaySelectedDate, setWorkdaySelectedDate] = useState(moment().format(DATE_DISPLAY_FORMAT))
  const [loadingHoursPicker, setLoadingHoursPicker] = useState(false)
  const [listBookingTime, setListBookingTime] = useState([])
  const [minMonthAvailable, setMinMonthAvailable] = useState(moment().format(DATE_DISPLAY_FORMAT))
  const [showServiceType, setShowServiceType] = useState(false)
  const [isServiceMappedBySchedule, setIsServiceMappedBySchedule] = useState(false)
  const [stationServiceOptions, setStationServiceOptions] = useState([])
  const [workdayFilter, setWorkdayFilter] = useState({
    stationsId: null,
    startDate: moment().format(DATE_DISPLAY_FORMAT),
    endDate: moment().endOf('month').format(DATE_DISPLAY_FORMAT),
    vehicleType: VEHICLE_SUB_TYPE[0]?.vehicleType
  })
  const paramsScheduleTypeParams = (getQueryParams() || {})?.scheduleType
  const dataTheme = JSON.parse(localStorage.getItem(addKeyLocalStorage('dataTheme'))) || {}

  // khai báo các biến cho toàn trang
  const history = useHistory()
  const [isLoading, setIsLoading] = useState(false)

  // Kiểm tra các biển trong ENV
  const isZaloApp = process.env.REACT_APP_ZALO_AUTH_ENABLE * 1 === 1 // ==> dùng cho miniApp
  const MINIAPP_GTELPAY = window?._env_?.REACT_APP_MINIAPP_GTELPAY == '1'
  const MINIAPP_ZALOPAY = window?._env_?.REACT_APP_MINIAPP_ZALOPAY == '1' // dùng để tích hợp thanh toán qua ZALOPAY

  // state này để lấy thông tin trên params và hiển thị cho lần đầu tiên
  const [dataBookingParam, setDataBookingParam] = useState({})
  const [isInitLoading, setIsInitLoading] = useState(true)
  const { sdkToken, appThemeName } = useAppParamsContext() || {}
  const isNewUI = isNewUITheme(appThemeName) // BIDV, VNPT... (constants/theme)

  // state của các modal hiển thị thông báo
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [scheduleTypePopUp, setScheduleTypePopUp] = useState([])
  const [isModalErrOpen, setIsModalErrOpen] = useState(false)
  const [errorMessage, setErrorMessage] = useState('')
  const [errorStatus, setErrorStatus] = useState('error')
  const [isRedirectConsentChecked, setIsRedirectConsentChecked] = useState(false)
  const [isConfirmTermModalOpen, setIsConfirmTermModalOpen] = useState(false)
  const stationSearchTimeoutRef = React.useRef(null)
  const stationTypeDefaultAppliedRef = React.useRef(false)
  // Bản nháp form khi quay lại từ màn thanh toán (xem helper/bookingDraft): field nhập tay khôi phục lúc khởi tạo form,
  // trạm/ngày/giờ/dịch vụ phụ thuộc API nên chờ danh sách tải xong mới khôi phục, dùng xong thì bỏ để không ghi đè lựa chọn mới.
  const bookingDraftRef = React.useRef(getBookingDraftFromLocation(history.location))
  const pendingScheduleDraftRef = React.useRef(bookingDraftRef.current?.schedule?.stationsId ? bookingDraftRef.current.schedule : null)
  const pendingServiceDraftRef = React.useRef(
    bookingDraftRef.current?.schedule?.serviceId != null
      ? { stationsId: bookingDraftRef.current.schedule.stationsId, serviceId: bookingDraftRef.current.schedule.serviceId }
      : null
  )

  // states cho phương thức thanh toán
  const [zalopayPaymentMethod, setZalopayPaymentMethod] = useState(null)

  const getPublicPaymentMethod = async () => {
    try {
      const data = await PaymentService.getPaymentQRMethod()
      if (data['zaloPay']) {
        return setZalopayPaymentMethod(data['zaloPay'])
      }
    } catch (error) {
      console.log('error', error)
    }
  }

  // Đặt lịch có dịch vụ thu tiền trước: chưa có lịch, mở màn chi tiết đơn hàng để thanh toán.
  // Trả về true nếu response thuộc luồng thanh toán trước (caller không được báo đặt lịch thành công).
  const redirectToOrderPaymentIfPrepaid = (data) => {
    const prepaidRedirect = getPrepaidRedirect(data)
    if (!prepaidRedirect.isPrepaid) {
      return false
    }
    if (!prepaidRedirect.path) {
      setIsModalErrOpen(true)
      setErrorMessage(SCHEDULE_ERROR.INVALID_REQUEST)
      return true
    }
    // Giữ dữ liệu đã nhập để người dùng back lại từ màn thanh toán không phải nhập lại
    saveBookingDraftToHistory(history, buildBookingDraft(form.getFieldsValue(true), { isRedirectConsentChecked }))
    history.push(prepaidRedirect.path)
    return true
  }

  const isConfigEnabled = (value) => value === true || value === 1 || `${value}`.toLowerCase() === 'true' || `${value}` === '1'
  const getConfigText = (value) => (typeof value === 'string' ? value.trim() : '')
  // Sẽ ưu tiên biến miniAppVisible nếu có, nếu không mới dùng biến metadataRequired để check
  const getVisibleByMiniAppThenMetadata = (miniAppVisible, metadataRequired) => {
    if (miniAppVisible !== undefined && miniAppVisible !== null) {
      return miniAppVisible !== false && `${miniAppVisible}` !== 'false'
    }
    return metadataRequired === 1
  }
  const isNormalBookingFlow = !MINIAPP_GTELPAY && !MINIAPP_ZALOPAY
  const isConfirmBookingScheduleEnabled = isConfigEnabled(dataBookingParam?.confirmBookingScheduleEnabled)
  const confirmBookingScheduleUrl = getConfigText(dataBookingParam?.confirmBookingScheduleUrl)
  const confirmBookingScheduleTerm = getConfigText(dataBookingParam?.confirmBookingScheduleTerm)
  const shouldUseConfirmBookingSchedule = isNormalBookingFlow && isConfirmBookingScheduleEnabled && !!confirmBookingScheduleUrl
  const shouldShowConfirmBookingTerm = isNormalBookingFlow && isConfirmBookingScheduleEnabled && !!confirmBookingScheduleTerm

  const getStationConfigByApiKey = (paramsFromUrl) => {
    setIsInitLoading(true)
    const apiKey = paramsFromUrl?.apiKey || paramsFromUrl?.apikey || localStorage.getItem('apiKey') || process.env.REACT_APP_APIKEY || undefined
    return SystemConfigurationsService.getStationConfigByApiKey({ apiKey: apiKey })
      .then((result) => {
        const stationMiniAppLink = JSON.parse(result?.[0]?.stationMiniAppLink || '{}')
        setDataBookingParam({ ...stationMiniAppLink, ...paramsFromUrl })
      })
      .catch((err) => {
        setErrorMessage('Lấy thông tin cấu hình thất bại.')
        setIsModalErrOpen(true)
      })
      .finally(() => {
        setIsInitLoading(false)
      })
  }

  const GtelBookingConsultantSchedule = (values) => {
    setIsLoading(true)
    return BookingService.createOrderSchedule(values)
      .then((result) => {
        const { error: rsMess, statusCode, data } = result
        if (statusCode !== 200) {
          setIsModalErrOpen(true)
          setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
          return false
        }
        const { paymentUrl } = data
        const customerScheduleId = data?.[0]
        // Gọi API thanh toán nếu ở môi trường GTEL
        if (MINIAPP_GTELPAY) {
          BookingService.createPayment({
            customerScheduleId,
            paymentMethodType: PAYMENT_TYPE.GTEL_PAY,
            paymentMethodSubType: PAYMENT_SUB_TYPE.GTEL_WEBINAPP
          }).then((result) => {
            const orderId = result?.data?.inAppGtelOrderId
            if (result?.isSuccess && orderId) {
              Gtel.GtelPayJSBridge?.payOrder({ order_id: orderId })
            }
          })
        }
        setScheduleTypePopUp(values.scheduleType)
        if (paymentUrl?.length > 0) {
          setTimeout(() => {
            window.open(paymentUrl, '_blank')
          }, 500)
        }
        return true
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  const GtelCreateBookingSchedule = (values) => {
    setIsLoading(true)
    return BookingService.createOrderSchedule(values)
      .then((result) => {
        const { error: rsMess, statusCode, data } = result

        if (statusCode !== 200) {
          setIsModalErrOpen(true)
          setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
          return false
        }
        const scheduleId = data?.[0]
        if (MINIAPP_GTELPAY && scheduleId) {
          BookingService.createPayment({
            customerScheduleId: scheduleId,
            stationServicesList: values['stationServicesList'],
            paymentMethodType: PAYMENT_TYPE.GTEL_PAY,
            paymentMethodSubType: PAYMENT_SUB_TYPE.GTEL_WEBINAPP
          }).then((result) => {
            const orderId = result?.data?.inAppGtelOrderId
            if (orderId) {
              Gtel.GtelPayJSBridge?.payOrder({ order_id: orderId })
            }
          })
        }
        return true
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  const bookingConsultantSchedule = (values) => {
    setIsLoading(true)
    return BookingService.createConsultantSchedule(values, sdkToken)
      .then((result) => {
        const { error: rsMess, statusCode, data } = result
        if (statusCode !== 200) {
          setIsModalErrOpen(true)
          setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
          return false
        }
        if (redirectToOrderPaymentIfPrepaid(data)) {
          return false
        }
        const { customerScheduleId, paymentUrl } = data
        // Gọi API thanh toán nếu ở môi trường GTEL
        if (MINIAPP_GTELPAY) {
          BookingService.createPayment({
            customerScheduleId,
            paymentMethodType: PAYMENT_TYPE.GTEL_PAY
          }).then((result) => {
            const orderId = result?.data?.inAppGtelOrderId
            if (result?.isSuccess && orderId) {
              Gtel.GtelPayJSBridge?.payOrder({ order_id: orderId })
            }
          })
        }
        setScheduleTypePopUp(values.scheduleType)
        setIsModalOpen(true)
        if (paymentUrl?.length > 0) {
          setTimeout(() => {
            window.open(paymentUrl, '_blank')
          }, 500)
        }
        return true
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  const createBookingSchedule = (values) => {
    setIsLoading(true)
    return BookingService.createSchedule(values, sdkToken)
      .then((result) => {
        const { error: rsMess, statusCode, data } = result

        if (statusCode !== 200) {
          setIsModalErrOpen(true)
          setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
          return false
        }
        if (redirectToOrderPaymentIfPrepaid(data)) {
          return false
        }
        const scheduleId = data?.[0]
        if (MINIAPP_GTELPAY && scheduleId) {
          BookingService.createPayment({
            customerScheduleId: scheduleId,
            stationServicesList: values['stationServicesList'],
            paymentMethodType: PAYMENT_TYPE.GTEL_PAY
          }).then((result) => {
            const orderId = result?.data?.inAppGtelOrderId
            if (orderId) {
              Gtel.GtelPayJSBridge?.payOrder({ order_id: orderId })
            }
          })
        }
        setIsModalOpen(true)
        return true
      })
      .finally(() => {
        setIsLoading(false)
      })
  }


  const handlePaymentInZaloPay = async (app_id, zp_trans_token) => {
    return window.zlpSdk.Payment.startCashier({
      orders: [
        {
          order_type: 1,
          order: {
            app_id: app_id,
            zp_trans_token: zp_trans_token
          }
        }
      ],
      callback: (data) => {
        switch (data.payment_event) {
          case 'PAYMENT_COMPLETED':
            // onOpen()
            break
          case 'PAYMENT_CANCEL':
            // onOpen()
            break
          default:
            console.log('Unhandled event:', data)
            break
        }
      }
    })
  }

  // const ZaloPayBookingConsultantSchedule = (values) => {
  //   setIsLoading(true)
  //   BookingService.createOrderSchedule(values)
  //     .then((result) => {
  //       const { error: rsMess, statusCode, data } = result
  //       if (statusCode !== 200) {
  //         setIsModalErrOpen(true)
  //         setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
  //         return
  //       }
  //       const { paymentUrl } = data
  //       const customerScheduleId = data?.[0]
  //       // Gọi API thanh toán nếu ở môi trường GTEL
  //       if (MINIAPP_ZALOPAY) {
  //         BookingService.createPayment({
  //           customerScheduleId,
  //           paymentMethodType: zalopayPaymentMethod?.paymentMethodType,
  //           paymentMethodId: zalopayPaymentMethod?.paymentMethodId
  //         }).then((result) => {
  //           console.log('result', result)
  //           const app_id = result?.data?.app_id
  //           const zp_trans_token = result?.data?.zp_trans_token
  //           if (result?.isSuccess && app_id && zp_trans_token) {
  //             handlePaymentInZaloPay(app_id, zp_trans_token)
  //           }
  //         })
  //       }
  //       setScheduleTypePopUp(values.scheduleType)
  //       if (paymentUrl?.length > 0) {
  //         setTimeout(() => {
  //           window.open(paymentUrl, '_blank')
  //         }, 500)
  //       }
  //     })
  //     .finally(() => {
  //       setIsLoading(false)
  //     })
  // }

  const ZaloPayCreateBookingSchedule = (values) => {
    setIsLoading(true)
    return BookingService.createOrderSchedule(values)
      .then((result) => {
        const { error: rsMess, statusCode, data } = result

        if (statusCode !== 200) {
          setIsModalErrOpen(true)
          setErrorMessage(SCHEDULE_ERROR[rsMess] || SCHEDULE_ERROR.INVALID_REQUEST)
          return false
        }
        const scheduleId = data?.[0]
        if (MINIAPP_ZALOPAY && scheduleId) {
          BookingService.createPayment({
            customerScheduleId: scheduleId,
            stationServicesList: values['stationServicesList'],
            paymentMethodType: zalopayPaymentMethod?.paymentMethodType,
            paymentMethodId: zalopayPaymentMethod?.paymentMethodId
          }).then((result) => {
            const app_id = result?.data?.paymentQR?.paymentGatewayData?.app_id
            const zp_trans_token = result?.data?.paymentQR?.paymentGatewayData?.zp_trans_token
            if (app_id && zp_trans_token) {
              handlePaymentInZaloPay(app_id, zp_trans_token)
            }
          })
        }
        return true
      })
      .finally(() => {
        setIsLoading(false)
      })
  }

  const onFinish = async (values) => {
    if (shouldShowConfirmBookingTerm && !isRedirectConsentChecked) {
      setErrorMessage('Vui lòng đọc và đồng ý với Điều khoản chia sẻ dữ liệu trước khi đặt lịch.')
      setIsModalErrOpen(true)
      return
    }

    const stationsId = values?.stationsId ?? form.getFieldValue('stationsId') ?? stationSelected?.stationsId
    const vehicleSubCategory = values?.vehicleSubCategory ?? form.getFieldValue('vehicleSubCategory') ?? dataBookingParam?.vehicleSubCategory
    const isConsultantOrder = scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT
    const isStationFieldHidden = dataBookingParam?.visible_StationsCode === false
    const isConfigStationNull = !`${dataBookingParam?.stationsCode || ''}`.trim()

    const data = {
      licensePlates: normalizePlate(values.licensePlates),
      phone: values.phone,
      fullnameSchedule: values.name || undefined,
      email: values.email,
      dateSchedule: workdaySelectedDate,
      time: values?.time?.scheduleTime || form.getFieldValue('time')?.scheduleTime,
      vehicleType: workdayFilter.vehicleType,
      licensePlateColor: values.licensePlateColor,
      scheduleType: values.scheduleType,
        // Trạm A: trạm giới thiệu, lấy từ mã nhập ở /baoduong/referStation hoặc /cuuho/referStation
      referStationId: dataBookingParam?.referStationId ? Number(dataBookingParam.referStationId) : undefined,

      vehicleSubType: values.vehicleSubType,
      vehicleSubCategory: vehicleSubCategory,
      certificateSeries: values.certificateSeries
    }
    const isSystemConsultantOrder = isConsultantOrder && isStationFieldHidden && isConfigStationNull
    if (stationsId != null && !isSystemConsultantOrder) {
      data.stationsId = stationsId
    }
    if (values.serviceId && (Number(values.scheduleType) === SCHEDULE_TYPE_MINIAPP.E_TICKET_SALE || isServiceMappedBySchedule || dataBookingParam?.visible_stationService === true)) {
      data.stationServicesList = [values.serviceId]
    }
    // dùng cho ZALOPAY
    // if (scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT && MINIAPP_ZALOPAY) {
    //   ZaloPayBookingConsultantSchedule(data)
    // }

    let isBookingCreated = false

    if (scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT && MINIAPP_GTELPAY) {
      isBookingCreated = await GtelBookingConsultantSchedule(data)
    } else if (scheduleCategory === SCHEDULE_BOOKING_TYPE.SCHEDULE && MINIAPP_GTELPAY) {
      isBookingCreated = await GtelCreateBookingSchedule(data)
    } else if (scheduleCategory === SCHEDULE_BOOKING_TYPE.SCHEDULE && MINIAPP_ZALOPAY) {
      isBookingCreated = await ZaloPayCreateBookingSchedule(data)
    } else if (scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT) {
      isBookingCreated = await bookingConsultantSchedule(data)
    } else if (scheduleCategory === SCHEDULE_BOOKING_TYPE.SCHEDULE) {
      isBookingCreated = await createBookingSchedule(data)
    }

    // Gọi lại API để lấy ngày giờ trống mới nhất sau khi đặt lịch thành công
    if (isBookingCreated && data.stationsId && data.vehicleType) {
      await onChangeStation(data.stationsId, data.vehicleType, stationSelected)
    }
  }

  const getMetaData = () => {
    return fetchMetadataWithCache()
      .then(async (result) => {
        const { statusCode, data } = result
        if (statusCode !== 200 || !data?.SCHEDULE_TYPE) {
          firstScheduleTypeHandler()
          return
        }

        const newValues = Object.values(data.SCHEDULE_TYPE).filter((item) => item?.scheduleType && item?.scheduleTypeEnable).map((item) => ({
          value: item?.scheduleType,
          requireScheduleDate: item?.requireScheduleDate,
          requireScheduleStation: item?.requireScheduleStation,
          requireScheduleTime: item?.requireScheduleTime,
          scheduleCategory: item?.scheduleCategory,
          priceTTDK: item?.priceTTDK,
          label: (
            <div className="d-flex ai-c j-sb w-100">
              <span>{item?.scheduleTypeName || SCHEDULE_TITLE[item?.scheduleType]?.title}</span>
            </div>
          )
        }))

        const configScheduleType = +dataBookingParam?.scheduleType
        if (configScheduleType && !newValues.some((item) => +item?.value === configScheduleType)) {
          const fullMetadataResult = await fetchFullMetadataWithCache().catch(() => null)
          const fullScheduleType = Object.values(fullMetadataResult?.data?.SCHEDULE_TYPE || {}).find((item) => +item?.scheduleType === configScheduleType)
          if (fullScheduleType) {
            newValues.push({
              value: fullScheduleType?.scheduleType,
              requireScheduleDate: fullScheduleType?.requireScheduleDate,
              requireScheduleStation: fullScheduleType?.requireScheduleStation,
              requireScheduleTime: fullScheduleType?.requireScheduleTime,
              scheduleCategory: fullScheduleType?.scheduleCategory,
              priceTTDK: fullScheduleType?.priceTTDK,
              label: (
                <div className="d-flex ai-c j-sb w-100">
                  <span>{fullScheduleType?.scheduleTypeName || SCHEDULE_TITLE[fullScheduleType?.scheduleType]?.title}</span>
                </div>
              )
            })
          }
        }

        const scheduleTypeWithParams = newValues.find((item) => item.value === +form.getFieldValue('scheduleType'))
        setScheduleCategory(scheduleTypeWithParams?.scheduleCategory || SCHEDULE_BOOKING_TYPE.SCHEDULE)
        setScheduleTypes(newValues)
        const stationTypes = Object.values(data?.STATION_TYPE_OBJECTS || data?.STATION_TYPE || {})
          .filter((item) => item?.stationType !== undefined && item?.stationTypeName)
          .map((item) => ({
            value: item.stationType,
            label: item.stationTypeName
          }))
        setStationTypeOptions(stationTypes)
      })
      .catch(() => {
        firstScheduleTypeHandler()
      })
  }

  const getDisplayTextByScheduleTimeStatus = (element) => {
    const fullSchedule = element?.totalSchedule > 0 && element?.totalBookingSchedule >= element?.totalSchedule
    const hasBooking = !!element?.totalBookingSchedule
    const hasSchedule = !!element?.totalSchedule

    if (element?.scheduleTimeStatus === 0) {
      if (fullSchedule) {
        return <div style={{ color: 'var(--error-btn-color)' }}>Đã đầy</div>
      }

      if (hasBooking) {
        return `${element.totalBookingSchedule}`
      }

      return <div style={{ color: 'var(--error-btn-color)' }}>Ngưng nhận lịch</div>
    }

    if (hasSchedule || hasBooking) {
      return `${element.totalBookingSchedule || 0}/${element.totalSchedule}`
    }

    const isEnableBooking = hasEnabledBooking(stationBookingConfig)

    return isEnableBooking ? (
      <div style={{ color: 'var(--error-btn-color)' }}>Ngưng nhận lịch</div>
    ) : (
      `${element.totalBookingSchedule || 0} Lịch đang chờ`
    )
  }

  function parseStationBookingConfig(configStr) {
    if (!configStr) return null
    try {
      return JSON.parse(configStr)
    } catch (error) {
      return null
    }
  }

  function hasEnabledBooking(config = []) {
    return (config || []).some((item) => Number(item?.enableBooking) === 1)
  }

  function getStationBookingConfig(stationOrStationId) {
    const resolvedId = stationOrStationId || form.getFieldValue('stationsId')
    const stationConfig = stationOrStationId?.stationBookingConfig
      ? parseStationBookingConfig(stationOrStationId.stationBookingConfig)
      : parseStationBookingConfig(
        (listStation || []).find((item) => `${item?.stationsId}` === `${resolvedId}` || `${item?.value}` === `${resolvedId}`)?.stationBookingConfig
      )

    return stationConfig || stationBookingConfig || []
  }

  function getStationAcceptBooking(stationOrStationId) {
    return hasEnabledBooking(getStationBookingConfig(stationOrStationId)) ? 1 : 0
  }

  function getScheduleDateDisplayConfig(item, stationAcceptBooking, minSelectableDate = null) {
    const scheduleDate = moment(item?.scheduleDate, DATE_DISPLAY_FORMAT, true)
    if (minSelectableDate && scheduleDate.isValid() && scheduleDate.isBefore(minSelectableDate, 'day')) {
      return { disabled: true, isFull: false, text: '' }
    }

    const totalSchedule = item?.totalSchedule
    const totalBookingSchedule = item?.totalBookingSchedule
    const isMissingData = totalSchedule === null || totalSchedule === undefined || totalBookingSchedule === null || totalBookingSchedule === undefined
    const isFull = totalSchedule > 0 && totalBookingSchedule >= totalSchedule

    if (isMissingData) {
      return { disabled: true, isFull: false, text: '' }
    }

    if (item?.scheduleDateStatus == 0) {
      if (!stationAcceptBooking) {
        return { disabled: false, isFull: false, text: `Đang chờ ${totalBookingSchedule || 0}` }
      }
      if (isFull) {
        return { disabled: true, isFull: true, text: 'Đã đầy' }
      }
      return { disabled: true, isFull: false, text: '' }
    }

    if (item?.scheduleDateStatus == 1) {
      if (totalSchedule <= 0) {
        return { disabled: true, isFull: false, text: '' }
      }
      if (isFull) {
        return { disabled: true, isFull: true, text: 'Đã đầy' }
      }
      return { disabled: false, isFull: false, text: `${totalBookingSchedule}/${totalSchedule}` }
    }

    return { disabled: true, isFull: false, text: '' }
  }

  function isDisabledScheduleTime(item) {
    const totalSchedule = item?.totalSchedule
    const totalBookingSchedule = item?.totalBookingSchedule
    const isMissingData = totalSchedule === null || totalSchedule === undefined || totalBookingSchedule === null || totalBookingSchedule === undefined

    if (isMissingData) return true
    if (item?.scheduleTimeStatus !== 1) return true
    if (totalSchedule <= 0) return true
    return totalBookingSchedule >= totalSchedule
  }

  function getBookingSearchStartDate() {
    const configuredDate = moment(dataBookingParam?.dateSchedule, [DATE_DISPLAY_FORMAT, moment.ISO_8601], true)
    const today = moment()

    if (configuredDate.isValid() && configuredDate.isAfter(today, 'day')) {
      return configuredDate
    }

    return today
  }

  const onChangeDate = (date, stationsId, vehicleType) => {
    setWorkdaySelectedDate(date)
    form.setFieldValue('dateSchedule', date)

    // Reset Time
    form.setFieldValue('time', undefined)
    setListBookingTime([])

    if (date && stationsId && vehicleType) {
      getBookingHours({
        stationsId: stationsId,
        date: date,
        vehicleType: vehicleType
      })
    }
  }

  const onChangeStation = async (stationsId, overrideVehicleType = null, stationOption = null) => {
    // Bản nháp ngày/giờ chỉ áp dụng cho đúng trạm đã chọn trước đó; đổi sang trạm khác thì bỏ
    const draftSchedule = pendingScheduleDraftRef.current && `${pendingScheduleDraftRef.current.stationsId}` === `${stationsId}` ? pendingScheduleDraftRef.current : null
    if (!draftSchedule) {
      pendingScheduleDraftRef.current = null
    }

    // Reset Date & Time
    form.setFieldValue('dateSchedule', undefined)
    form.setFieldValue('time', undefined)
    setWorkdaySelectedDate(undefined)
    setListBookingDate([])
    setListBookingTime([])

    if (!stationsId) {
      setStationSelected(null)
      setStationBookingConfig([])
      setWorkdayFilter((prev) => ({ ...prev, stationsId: undefined }))
      setIsWorkdayLoading(false)
      return
    }

    const selectedStation =
      stationOption || (listStation || []).find((item) => `${item?.stationsId}` === `${stationsId}` || `${item?.value}` === `${stationsId}`) || null
    const selectedStationConfig = getStationBookingConfig(selectedStation || stationsId)
    const stationAcceptBooking = hasEnabledBooking(selectedStationConfig) ? 1 : 0

    setStationSelected(selectedStation)
    setStationBookingConfig(selectedStationConfig)

    try {
      const vType = overrideVehicleType || workdayFilter.vehicleType || VEHICLE_SUB_TYPE[0].vehicleType
      const f = { ...workdayFilter, stationsId, vehicleType: vType }

      setIsWorkdayLoading(true)
      const result = await findFirstAvailableDateRange(f, stationAcceptBooking)
      if (!result) {
        setErrorMessage('Không tìm thấy ngày giờ hẹn còn trống.')
        setIsModalErrOpen(true)
        setIsWorkdayLoading(false)
        return
      }

      // Ngày trong bản nháp có thể thuộc tháng sau tháng có ngày trống đầu tiên: tải đúng tháng đó để chọn lại
      const draftMonthFilter = getDraftDateMonthFilter(result.filter, draftSchedule?.dateSchedule)
      const actualFilter = draftMonthFilter || result.filter
      setWorkdayFilter(actualFilter)
      getBookingDate(actualFilter, draftMonthFilter ? null : result.bookingDates, draftSchedule?.dateSchedule || result.selectedDate, stationAcceptBooking)
    } catch (err) {
      console.error(err)
      form.setFieldValue('dateSchedule', undefined)
      form.setFieldValue('time', undefined)
      setWorkdaySelectedDate(undefined)
      setListBookingDate([])
      setListBookingTime([])
      setIsWorkdayLoading(false)
    }
  }

  // Filter tháng chứa ngày hẹn trong bản nháp; null nếu ngày không hợp lệ, đã qua hoặc cùng tháng với filter hiện tại
  function getDraftDateMonthFilter(currentFilter, draftDate) {
    const date = moment(draftDate, DATE_DISPLAY_FORMAT, true)
    const currentStart = moment(currentFilter?.startDate, DATE_DISPLAY_FORMAT, true)
    if (!draftDate || !date.isValid() || !currentStart.isValid() || date.isBefore(currentStart, 'day') || date.isSame(currentStart, 'month')) {
      return null
    }
    return {
      ...currentFilter,
      startDate: date.clone().startOf('month').format(DATE_DISPLAY_FORMAT),
      endDate: date.clone().endOf('month').format(DATE_DISPLAY_FORMAT)
    }
  }

  function getBookingHours(params) {
    // Giờ trong bản nháp chỉ áp dụng khi đúng trạm và ngày đã chọn trước đó; lần tải giờ này dùng xong bản nháp
    const pendingSchedule = pendingScheduleDraftRef.current
    const draftScheduleTime =
      pendingSchedule && `${pendingSchedule.stationsId}` === `${params.stationsId}` && pendingSchedule.dateSchedule === params.date ? pendingSchedule.scheduleTime : null
    pendingScheduleDraftRef.current = null

    setLoadingHoursPicker(true)
    BookingService.getBookingHours(params)
      .then((data) => {
        if (data.statusCode == 505) {
          setListBookingTime([])
          setErrorMessage('Không tìm thấy giờ hẹn còn trống.')
          setIsModalErrOpen(true)
          return
        }

        let tmp = data || []
        if (tmp.length > 0) {
          tmp.forEach((element) => {
            element.disabled = isDisabledScheduleTime(element)
            element.label = (
              <div className="ai-c j-sb w-100">
                <div>{changeTime(element.scheduleTime)}</div>
                <div className="text-primary">{getDisplayTextByScheduleTimeStatus(element)}</div>
              </div>
            )
            element.value = element.disabled
          })

          const firstAvailableTime = (draftScheduleTime && tmp.find((item) => !item.disabled && item.scheduleTime === draftScheduleTime)) || tmp.find((item) => !item.disabled)
          if (firstAvailableTime) {
            form.setFieldValue('time', firstAvailableTime)
          } else {
            form.setFieldValue('time', undefined)
            setErrorMessage('Không tìm thấy giờ hẹn còn trống.')
            setIsModalErrOpen(true)
          }
          setListBookingTime(tmp)
        } else {
          setListBookingTime([])
          form.setFieldValue('time', undefined)
          setErrorMessage('Không tìm thấy giờ hẹn còn trống.')
          setIsModalErrOpen(true)
        }
      })
      .catch(() => {
        setErrorMessage('Lấy thông tin giờ hẹn thất bại.')
        setIsModalErrOpen(true)
        setListBookingTime([])
      })
      .finally(() => {
        setLoadingHoursPicker(false)
      })
  }

  const getBookingDate = (filterArgs, bookingDatesData = null, selectedDateOverride = null, stationAcceptBookingOverride = null) => {
    const fetchFilter = filterArgs || workdayFilter
    const stationAcceptBooking = stationAcceptBookingOverride === null ? getStationAcceptBooking(fetchFilter?.stationsId) : stationAcceptBookingOverride
    const handleBookingDateResponse = (data) => {
      if (data?.statusCode == 505) {
        setListBookingDate([])
        setErrorMessage('Không tìm thấy ngày hẹn còn trống.')
        setIsModalErrOpen(true)
        return undefined
      }

      if (data.length > 0) {
        let tmp = data || []
        tmp.forEach((element) => {
          const config = getScheduleDateDisplayConfig(element, stationAcceptBooking, getBookingSearchStartDate())
          element.disabled = config.disabled
          element.displayText = config.text
          element.isFull = config.isFull
          element.value = element.scheduleDate
        })
        setListBookingDate(tmp)

        const firstAvailableSchedule =
          tmp.find((item) => item.scheduleDate === selectedDateOverride && !item.disabled) ||
          tmp.find((item) => !item.disabled)
        if (!firstAvailableSchedule) {
          setErrorMessage('Không tìm thấy ngày hẹn còn trống.')
          setIsModalErrOpen(true)
        }
        return firstAvailableSchedule?.scheduleDate
      } else {
        setListBookingDate([])
        setErrorMessage('Không tìm thấy ngày hẹn còn trống.')
        setIsModalErrOpen(true)
        return undefined
      }
    }

    setIsWorkdayLoading(true)

    if (bookingDatesData !== null && bookingDatesData !== undefined) {
      const selectedDate = handleBookingDateResponse(bookingDatesData)
      setIsWorkdayLoading(false)
      onChangeDate(selectedDate, fetchFilter.stationsId, fetchFilter.vehicleType)
      return
    }

    BookingService.getBookingDate(fetchFilter)
      .then((data) => {
        const selectedDate = handleBookingDateResponse(data)
        setIsWorkdayLoading(false)
        onChangeDate(selectedDate, fetchFilter.stationsId, fetchFilter.vehicleType)
      })
      .catch(() => {
        setListBookingDate([])
        setIsWorkdayLoading(false)
      })
  }

  const pickDefaultStation = (stations = []) => {
    const activeStations = stations.filter((station) => station.stationStatus === 1)
    return (
      activeStations.find((station) => station.enablePriorityMode >= 1 && station.hasBookingEnabled) ||
      activeStations[0] ||
      stations.find((station) => !station.disabled) ||
      stations[0]
    )
  }

  // Tìm trạm theo mã đã cấu hình. Trạm cấu hình có thể không phải trung tâm đăng kiểm (vd garage, loại 3)
  // nên lấy đúng loại trạm từ chi tiết trạm; không lấy được thì mới dùng trung tâm đăng kiểm.
  async function searchConfiguredStationByCode(stationsCode, stationArea, configuredStationsId) {
    let stationType = STATION_TYPE_EXTERNAL
    if (configuredStationsId) {
      const stationDetail = await BookingService.getDetailStation({ id: Number(configuredStationsId) })
      if (Number.isInteger(stationDetail?.stationType) && stationDetail.stationType > 0) {
        stationType = stationDetail.stationType
      }
    }

    return BookingService.searchStationList({
      filter: { stationArea, stationType },
      searchText: stationsCode,
      skip: 0,
      limit: 20
    })
  }

  function getStations(filter = null, callback = null) {
    setIsStationLoading(true)
    const stationsCode = `${dataBookingParam?.stationsCode || ''}`.trim()
    const isSystemStationConfig = !stationsCode
    const stationArea = form.getFieldValue('vntId') || dataBookingParam?.vntId

    const stationListPromise = BookingService.searchStationList(filter)
    const stationByCodePromise = !isSystemStationConfig
      ? searchConfiguredStationByCode(stationsCode, stationArea, dataBookingParam?.stationsId).catch(() => null)
      : Promise.resolve(null)

    Promise.all([stationListPromise, stationByCodePromise])
      .then(([res, searchResult]) => {
        const stationList = (res?.data || []).map((station) => {
          const name = `${station.stationCode} - ${station.stationsAddress || station.stationsName}`
          let label = <div className="text-station-select">{name}</div>
          let disabled = false

          // Ưu tiên
          if (station.enablePriorityMode >= 1) {
            label = (
              <div className="text-station-select" style={{ display: 'flex', flexWrap: 'wrap' }}>
                <div className="ai-c" style={{ display: 'inline-flex', paddingRight: '4px' }}>
                  <span className="priority-mode">Được ưu tiên</span>
                </div>
                {name}
              </div>
            )
          }

          // Check stationBookingConfig
          const bookingConfig = parseStationBookingConfig(station?.stationBookingConfig) || []
          const hasBookingEnabled = hasEnabledBooking(bookingConfig)

          if (!hasBookingEnabled) {
            label = (
              <div className="text-station-select" style={{ display: 'flex', flexWrap: 'wrap' }}>
                {name}
              </div>
            )
            disabled = false
          }

          // Trạng thái trạm
          if (station.stationStatus === 0) {
            disabled = true
            label = (
              <div className="text-station-select" style={{ color: 'var(--error-btn-color)', display: 'flex', flexWrap: 'wrap' }}>
                <div
                  className="ai-c disable-station"
                  style={{
                    display: 'inline-flex',
                    border: '1px solid var(--error-btn-color)',
                    borderRadius: '4px',
                    marginRight: '4px'
                  }}>
                  <span style={{ padding: '0 2px' }}>Ngưng hoạt động</span>
                </div>
                {name}
              </div>
            )
          }

          return {
            ...station,
            label,
            value: station.stationsId,
            disabled,
            hasBookingEnabled
          }
        })

        if (typeof callback === 'function') {
          callback(stationList)
        } else {
          setListStation(stationList)
          const defaultStation = pickDefaultStation(stationList)
          const selectedScheduleType = form.getFieldValue('scheduleType') || dataBookingParam?.scheduleType
          const selectedScheduleTypeOption = [...(scheduleTypes || []), ...(optionServiceType || [])]
            .find((item) => `${item?.value}` === `${selectedScheduleType}`)
          const isConsultantByScheduleType = selectedScheduleTypeOption?.scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT
          const isStationFieldVisibleByConfig = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_StationsCode, selectedScheduleTypeOption?.requireScheduleStation)

          let targetStationId = defaultStation?.stationsId

          let resolvedStationByCode = (searchResult?.data || []).find((item) => `${item?.stationCode}`.toUpperCase() === stationsCode.toUpperCase())
          if (!resolvedStationByCode && !isSystemStationConfig) {
            resolvedStationByCode = stationList.find((item) => `${item?.stationCode}`.toUpperCase() === stationsCode.toUpperCase())
          }

          if (isSystemStationConfig) {
            targetStationId = isConsultantByScheduleType && !isStationFieldVisibleByConfig ? null : defaultStation?.stationsId
          } else {
            // Có cấu hình stationsCode:
            // - Consultant + ẩn field trạm: chỉ dùng station theo cấu hình, không có thì null.
            // - Các luồng còn lại: không có thì fallback station mặc định từ dropdown.
            if (isConsultantByScheduleType && !isStationFieldVisibleByConfig) {
              targetStationId = resolvedStationByCode?.stationsId || null
            } else {
              targetStationId = resolvedStationByCode?.stationsId || defaultStation?.stationsId || null
            }
          }

          let finalStationList = stationList
          if (resolvedStationByCode?.stationsId && !stationList.some((item) => `${item?.stationsId}` === `${resolvedStationByCode.stationsId}`)) {
            const name = `${resolvedStationByCode.stationCode} - ${resolvedStationByCode.stationsAddress || resolvedStationByCode.stationsName}`
            finalStationList = [
              {
                ...resolvedStationByCode,
                label: <div className="text-station-select">{name}</div>,
                value: resolvedStationByCode.stationsId,
                disabled: resolvedStationByCode.stationStatus === 0
              },
              ...stationList
            ]
            setListStation(finalStationList)
          }

          // Quay lại từ màn thanh toán: chọn lại trạm đã chọn nếu trạm vẫn còn hoạt động, không thì bỏ bản nháp lịch hẹn
          const pendingSchedule = pendingScheduleDraftRef.current
          if (pendingSchedule) {
            const draftStation = finalStationList.find((item) => `${item?.stationsId}` === `${pendingSchedule.stationsId}` && !item?.disabled)
            if (draftStation) {
              targetStationId = draftStation.stationsId
            } else {
              pendingScheduleDraftRef.current = null
            }
          }

          const targetStation = finalStationList?.find((item) => `${item?.stationsId}` === `${targetStationId}`) || null

          setStationSelected(targetStation)
          form.setFieldValue('stationsId', targetStationId)

          if (targetStationId) {
            onChangeStation(targetStationId, null, targetStation)
          } else {
            onChangeStation(undefined)
          }
        }
      })
      .catch((err) => {
        setErrorMessage('Lấy thông tin trung tâm thất bại.')
        setIsModalErrOpen(true)
      })
      .finally(() => {
        setIsStationLoading(false)
      })
  }

  const handleSearchStation = (keyword) => {
    const searchText = `${keyword || ''}`.trim()
    const isValidSearchText = /^[a-zA-Z0-9]+$/.test(searchText)

    if (stationSearchTimeoutRef.current) {
      clearTimeout(stationSearchTimeoutRef.current)
    }

    if (!searchText || !isValidSearchText) {
      if (form.getFieldValue('vntId')) {
        getStations(
          {
            filter: {
              stationArea: form.getFieldValue('vntId'),
              stationType: Number(form.getFieldValue('stationType') ?? dataBookingParam?.stationType ?? defaultStationType)
            }
          },
          (stationList) => {
            setListStation(stationList)
          }
        )
      }
      return
    }

    stationSearchTimeoutRef.current = setTimeout(() => {
      setIsStationLoading(true)
      const params = {
        filter: {
          stationArea: form.getFieldValue('vntId'),
          stationType: Number(form.getFieldValue('stationType') ?? dataBookingParam?.stationType ?? defaultStationType)
        },
        searchText,
        skip: 0,
        limit: 50,
        order: {
          key: 'enablePriorityMode',
          value: 'desc'
        }
      }

      BookingService.searchStationList(params)
        .then((res) => {
          const stationList = (res?.data || []).map((station) => {
            const name = `${station.stationCode} - ${station.stationsAddress || station.stationsName}`
            let label = <div className="text-station-select">{name}</div>
            let disabled = false

            if (station.enablePriorityMode >= 1) {
              label = (
                <div className="text-station-select" style={{ display: 'flex', flexWrap: 'wrap' }}>
                  <div className="ai-c" style={{ display: 'inline-flex', paddingRight: '4px' }}>
                    <span className="priority-mode">Được ưu tiên</span>
                  </div>
                  {name}
                </div>
              )
            }

            if (station.stationStatus === 0) {
              disabled = true
            }

            return {
              ...station,
              label,
              value: station.stationsId,
              disabled
            }
          })
          setListStation(stationList)
        })
        .finally(() => {
          setIsStationLoading(false)
        })
    }, 400)
  }

  const stringToRealValue = (value) => {
    switch (value) {
      case 'true':
        return true
      case 'false':
        return false
      case 'null':
        return null
      case 'undefined':
        return undefined
      case 'NaN':
        return NaN
      default:
        if (!isNaN(value) && value.trim() !== '') {
          return Number(value)
        }
        return value
    }
  }

  function getStationAreas() {
    setIsStationAreaLoading(true)
    return BookingService.getStationAreaList()
      .then((data) => {
        if (data?.statusCode === 505) {
          return null
        }
        // Lưu vào localStorage
        localStorage.setItem('stationAreas', JSON.stringify(data?.data))
        return data?.data
      })
      .catch((error) => {
        setErrorMessage('Lấy thông tin khu vực thất bại.')
        setIsModalErrOpen(true)
        return null
      })
      .finally(() => {
        setIsStationAreaLoading(false)
      })
  }

  // BE trả dịch vụ gắn với loại lịch (isScheduleTypeMapped = true), FE chỉ hiển thị
  async function getStationServices(stationsId, scheduleType) {
    try {
      const response = await BookingService.getListStationService({ filter: { stationsId: stationsId }, scheduleType: scheduleType ? Number(scheduleType) : undefined })
      if (response?.isSuccess) {
        return {
          isScheduleTypeMapped: response.data.isScheduleTypeMapped === true,
          services: response.data.data.map((item) => ({
            value: item.stationServicesId,
            label: renderStationServiceLabel(item.serviceName, item.servicePrice),
            serviceName: item.serviceName,
            servicePrice: Number(item.servicePrice) || 0,
            serviceType: item.serviceType,
            parentServiceType: item.parentServiceType,
            isActive: item.isActive
          }))
        }
      }
      return { isScheduleTypeMapped: false, services: [] }
    } catch (error) {
      console.error('Error fetching station services:', error)
      return { isScheduleTypeMapped: false, services: [] }
    }
  }

  async function loadStationServicesByScheduleType(stationsId, scheduleType) {
    const parentServiceType = SCHEDULE_TYPE_PARENT_SERVICE_TYPE[scheduleType]
    form.setFieldValue('serviceId', undefined)
    setStationServiceOptions([])
    setIsServiceMappedBySchedule(false)

    if (!stationsId) {
      setShowServiceType(false)
      return
    }

    const { services, isScheduleTypeMapped } = await getStationServices(stationsId, scheduleType)
    // Trạm có dịch vụ gắn với loại lịch này thì dùng nguyên danh sách, ngược lại lọc theo nhóm mặc định
    const filteredServices = isScheduleTypeMapped
      ? services
      : services.filter((service) => service?.isActive === 1 && Number(service?.parentServiceType) === Number(parentServiceType))

    if (filteredServices.length > 0) {
      setIsServiceMappedBySchedule(isScheduleTypeMapped)
      setShowServiceType(true)
      if (Number(scheduleType) === SCHEDULE_TYPE_MINIAPP.E_TICKET_SALE) {
        form.setFieldValue('serviceId', filteredServices[0]?.value)
      }
      // Quay lại từ màn thanh toán: chọn lại dịch vụ nếu vẫn thuộc danh sách của trạm.
      // Danh sách có thể tải lại nhiều lần cho cùng trạm nên giữ bản nháp tới khi người dùng tự đổi dịch vụ/mục đích/trạm.
      const pendingService = pendingServiceDraftRef.current
      if (pendingService && `${pendingService.stationsId}` === `${stationsId}` && filteredServices.some((service) => `${service?.value}` === `${pendingService.serviceId}`)) {
        form.setFieldValue('serviceId', pendingService.serviceId)
      }
      setStationServiceOptions(filteredServices)
    } else {
      setShowServiceType(false)
    }
  }

  const handleCategory = (evt) => {
    const categoryOptionsMap = {
      [VEHICLE_SUB_CATEGORY.CAR]: VIHCLE_CATEGORY_OTO,
      [VEHICLE_SUB_CATEGORY.PASSENGER]: VIHCLE_CATEGORY_BUS,
      [VEHICLE_SUB_CATEGORY.TRUCKER]: VIHCLE_CATEGORY_TRUCK,
      [VEHICLE_SUB_CATEGORY.GROUP]: VIHCLE_CATEGORY_GROUP,
      [VEHICLE_SUB_CATEGORY.ROMOOCL]: VIHCLE_CATEGORY_MOOC,
      [VEHICLE_SUB_CATEGORY.CAR_SPECIALIZED]: VIHCLE_CATEGORY_PICKUP,
      [VEHICLE_SUB_CATEGORY.ORTHER]: VIHCLE_CATEGORY_SPECIALIZED
    }
    const options = categoryOptionsMap[evt]
    setVehicleSubCategoryOptions(options)
    form.setFieldValue('vehicleSubCategory', options[0]?.value)
  }

  const firstScheduleTypeHandler = () => {
    setScheduleTypes(() => {
      const data = Object.keys(SCHEDULE_TYPE_MINIAPP).map((key) => {
        return {
          key: key,
          value: SCHEDULE_TYPE_MINIAPP[key],
          label: SCHEDULE_TITLE[SCHEDULE_TYPE_MINIAPP[key]].title
        }
      })
      return data
    })
  }

  // FUNC: fill value X vào field X của form
  const fillFormValue = (fieldName, value) => {
    form.setFieldsValue({ [fieldName]: value })
  }

  //function lấy ra ngày và giờ đầu tiên có thể đặt lịch
  async function findFirstAvailableDateRange(baseDateFilter, stationAcceptBookingOverride = null) {
    const searchStartDate = getBookingSearchStartDate()
    let current = searchStartDate.clone().startOf('month')
    const endLimit = searchStartDate.clone().add(3, 'month').endOf('month')
    const stationAcceptBooking = stationAcceptBookingOverride === null ? getStationAcceptBooking(baseDateFilter?.stationsId) : stationAcceptBookingOverride

    while (current.isSameOrBefore(endLimit, 'month')) {
      const startDate = current.isSame(searchStartDate, 'month')
        ? searchStartDate.clone().format(DATE_DISPLAY_FORMAT)
        : current.clone().startOf('month').format(DATE_DISPLAY_FORMAT)
      const endDate = current.clone().endOf('month').format(DATE_DISPLAY_FORMAT)

      const requestParams = {
        ...baseDateFilter,
        startDate,
        endDate
      }

      try {
        const data = await BookingService.getBookingDate(requestParams)
        const bookingDates = Array.isArray(data) ? data : []
        const availableDates = bookingDates.filter((item) => {
          const config = getScheduleDateDisplayConfig(item, stationAcceptBooking, searchStartDate)
          return !config.disabled
        })

        for (const bookingDate of availableDates) {
          const bookingTimes = await BookingService.getBookingHours({
            stationsId: baseDateFilter?.stationsId,
            date: bookingDate.scheduleDate,
            vehicleType: baseDateFilter?.vehicleType
          })
          const selectedTime = Array.isArray(bookingTimes) ? bookingTimes.find((item) => !isDisabledScheduleTime(item)) : null

          if (selectedTime) {
            setMinMonthAvailable(requestParams.startDate)
            return {
              filter: requestParams,
              bookingDates: data,
              selectedDate: bookingDate.scheduleDate
            }
          }
        }
      } catch (err) {
        console.error(`Lỗi khi gọi API tháng ${current.format('MM/YYYY')}:`, err)
      }

      current = current.clone().add(1, 'month')
    }

    return null
  }

  async function getStationByApiKey(apiKey) {
    return new Promise((resolve) => {
      SystemConfigurationsService.getStationByApiKey(apiKey)
        .then((result = {}) => {
          if (!result) {
            return resolve(null)
          }
          return resolve(result)
        })
        .catch(() => {
          return resolve(null)
        })
    })
  }

  // ------------USE EFFECT------------------
  useEffect(() => {
    let isMounted = true
    const init = async () => {
      setIsInitLoading(true)
      try {
        await Promise.all([loadInitialData(), loadStationAreas()])
        await handleParams()
        await finalizeSetup()
      } finally {
        if (isMounted) {
          setIsInitLoading(false)
        }
      }
    }

    init()
    return () => {
      isMounted = false
    }
  }, [])

  const loadInitialData = async () => {
    const [meta, payment] = await Promise.all([getMetaData(), getPublicPaymentMethod()])
    return { meta, payment }
  }

  const loadStationAreas = async () => {
    const cached = localStorage.getItem('stationAreas')
    if (cached) {
      setListStationArea(JSON.parse(cached))
    } else {
      const areas = await getStationAreas()
      if (areas) setListStationArea(areas)
    }
  }

  const handleParams = async () => {
    const paramsFromUrl = getQueryParams()

    handleCategory(paramsFromUrl?.vehicleSubType || VEHICLE_SUB_TYPE[0]?.value)

    Object.entries(paramsFromUrl).forEach(([key, raw]) => {
      let value = raw
      if (key !== 'phone') value = stringToRealValue(raw)
      if (key === 'phone' && ['null', 'undefined', 'NaN'].includes(raw)) {
        value = null
      }
      paramsFromUrl[key] = value
      // fillFormValue(key, value)
    })
    await getStationConfigByApiKey(paramsFromUrl)
  }

  const finalizeSetup = () => {
    setLicensePlateColorList(PLATE_COLOR)
  }

  useEffect(() => {
    if (form.getFieldValue('vntId')) {
      getStations({
        filter: {
          stationArea: form.getFieldValue('vntId'),
          stationType: Number(form.getFieldValue('stationType') ?? dataBookingParam?.stationType ?? defaultStationType)
        }
      })
    }
  }, [form.getFieldValue('vntId'), form.getFieldValue('stationType')])

  useEffect(() => {
    const draftFields = bookingDraftRef.current?.fields || {}
    const initVehicleSubType = draftFields.vehicleSubType || dataBookingParam?.vehicleSubType || form.getFieldValue('vehicleSubType')
    if (initVehicleSubType) {
      handleCategory(initVehicleSubType) // Phân loại
      const vehicleType = VEHICLE_SUB_TYPE.find((item) => item.value === initVehicleSubType) // loại phương tiện
      setWorkdayFilter({
        ...workdayFilter,
        vehicleType: vehicleType?.vehicleType,
        stationsId: dataBookingParam?.stationsId
      })
    }
    if (dataBookingParam && Object.keys(dataBookingParam).length > 0) {
      // Chỉ set tên và số điện thoại nếu chưa có giá trị (ưu tiên GTEL/Zalo)
      const currentValues = form.getFieldsValue();
      form.setFieldsValue({
        name: currentValues.name || dataBookingParam.name || gtelpayUser?.fullName || zaloUserName,
        phone: currentValues.phone || dataBookingParam.phone || gtelpayUser?.phoneNumber || zaloUserPhone,
        vehicleSubType: dataBookingParam.vehicleSubType || VEHICLE_SUB_TYPE[0]?.value,
        scheduleType: dataBookingParam.scheduleType || optionServiceType[0]?.value,
        licensePlateColor: dataBookingParam.licensePlateColor || licensePlateColorList[0]?.value,
        vntId: dataBookingParam.vntId || listStationArea[0]?.value,
        vehicleSubCategory: dataBookingParam.vehicleSubCategory || vehicleSubCategoryOptions[0]?.value,
        certificateSeries: dataBookingParam.certificateSeries || undefined,
        licensePlates: normalizePlate(dataBookingParam.licensePlates) || undefined,
        stationType: dataBookingParam.stationType ?? defaultStationType,
        stationsId: dataBookingParam.stationsId || undefined,
        // Quay lại từ màn thanh toán: dữ liệu người dùng đã nhập ưu tiên hơn giá trị mặc định/cấu hình
        ...draftFields
      })
      if (bookingDraftRef.current) {
        if (draftFields.stationType !== undefined) {
          stationTypeDefaultAppliedRef.current = true
        }
        setIsRedirectConsentChecked(!!bookingDraftRef.current.isRedirectConsentChecked)
      }
    }
  }, [dataBookingParam])

  useEffect(() => {
    if (stationTypeDefaultAppliedRef.current) return
    if (!stationTypeOptions || stationTypeOptions.length <= 0) return

    const hasConfiguredStationType =
      dataBookingParam?.stationType !== undefined &&
      dataBookingParam?.stationType !== null &&
      dataBookingParam?.stationType !== ''

    if (hasConfiguredStationType) {
      stationTypeDefaultAppliedRef.current = true
      return
    }

    form.setFieldValue('stationType', defaultStationType)
    stationTypeDefaultAppliedRef.current = true
  }, [stationTypeOptions, dataBookingParam?.stationType, defaultStationType])

  useEffect(() => {
    if (isZaloApp) {
      form.setFieldValue('phone', zaloUserPhone)
      form.setFieldValue('name', zaloUserName)
      const draftFields = bookingDraftRef.current?.fields || {}
      form.setFieldValue('vehicleSubType', draftFields.vehicleSubType || dataBookingParam?.vehicleSubType || VEHICLE_SUB_TYPE[0]?.value)
      form.setFieldValue('scheduleType', draftFields.scheduleType || dataBookingParam?.scheduleType || optionServiceType[0]?.value)
      form.setFieldValue('licensePlateColor', draftFields.licensePlateColor || dataBookingParam?.licensePlateColor || licensePlateColorList[0]?.value)
      form.setFieldValue('vehicleSubCategory', draftFields.vehicleSubCategory || dataBookingParam?.vehicleSubCategory || vehicleSubCategoryOptions[0]?.value)
    }
  }, [isZaloApp, zaloUserPhone, zaloUserName])

  useEffect(() => {
    const configuredScheduleType = +dataBookingParam?.scheduleType
    if (!configuredScheduleType) return
    if (scheduleTypes.some((item) => +item?.value === configuredScheduleType)) return
    getMetaData()
  }, [dataBookingParam?.scheduleType])

  useEffect(() => {
    return () => {
      if (stationSearchTimeoutRef.current) {
        clearTimeout(stationSearchTimeoutRef.current)
      }
    }
  }, [])

  // GTEL: Fill user data
  useEffect(() => {
    if (gtelpayUser?.phoneNumber && !isZaloApp) {
      if (gtelpayUser.fullName) form.setFieldValue('name', gtelpayUser.fullName)
      form.setFieldValue('phone', gtelpayUser.phoneNumber)
    }
  }, [gtelpayUser, isZaloApp])

  const isShowStationDateTime = useMemo(() => {
    const selectedOption = scheduleTypes.find((item) => item.value === form.getFieldValue('scheduleType'))
    const showStationField = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_StationsCode, selectedOption?.requireScheduleStation)
    const showDateField = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_dateSchedule, selectedOption?.requireScheduleDate)
    const showTimeField = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_timeSchedule, selectedOption?.requireScheduleTime)
    const showAreaField = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_StationArea, showStationField || showDateField || showTimeField ? 1 : 0)

    return {
      showStationField,
      showDateField,
      showTimeField,
      showAreaField
    }
  }, [dataBookingParam, form.getFieldValue('scheduleType'), scheduleTypes])

  const stationOptions = useMemo(() => listStation, [listStation])
  const selectedScheduleType = form.getFieldValue('scheduleType')
  const selectedStationId = form.getFieldValue('stationsId')
  const isServiceRequired = Number(selectedScheduleType) === SCHEDULE_TYPE_MINIAPP.E_TICKET_SALE
  const isServiceVisible = isServiceRequired || isServiceMappedBySchedule || dataBookingParam?.visible_stationService === true
  const isServiceFieldRequired = isServiceRequired || (isServiceVisible && dataBookingParam?.require_stationService === true)

  useEffect(() => {
    if (selectedStationId) {
      loadStationServicesByScheduleType(selectedStationId, selectedScheduleType)
      return
    }

    if (scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT) {
      getStationByApiKey(dataBookingParam?.apiKey || dataBookingParam?.apikey || localStorage.getItem('apiKey') || process.env.REACT_APP_APIKEY).then((station) => {
        if (station) {
          loadStationServicesByScheduleType(station?.stationsId, selectedScheduleType)
        }
      })
      return
    }

    setShowServiceType(false)
    form.setFieldValue('serviceId', undefined)
  }, [selectedScheduleType, selectedStationId, scheduleCategory, dataBookingParam])

  useEffect(() => {
    const scheduleTypeWithParams = scheduleTypes.find((item) => item.value === +form.getFieldValue('scheduleType'))
    setScheduleCategory(scheduleTypeWithParams?.scheduleCategory || SCHEDULE_BOOKING_TYPE.SCHEDULE)
  }, [scheduleTypes, form.getFieldValue('scheduleType')])

  useEffect(() => {
    if (!shouldShowConfirmBookingTerm) {
      setIsRedirectConsentChecked(false)
    }
  }, [shouldShowConfirmBookingTerm])

  const isAreaFieldVisible = isShowStationDateTime.showAreaField && dataBookingParam?.visible_StationArea !== false
  const isStationFieldVisible = isShowStationDateTime.showStationField && dataBookingParam?.visible_StationsCode !== false
  const isDateFieldVisible = isShowStationDateTime.showDateField && dataBookingParam?.visible_dateSchedule !== false
  const isTimeFieldVisible = isShowStationDateTime.showTimeField && dataBookingParam?.visible_timeSchedule !== false

  const canInteractWithAreaField = isAreaFieldVisible && !isStationAreaLoading
  const canInteractWithStationField = isStationFieldVisible && !!form.getFieldValue('vntId') && !isStationLoading
  const canInteractWithDateField = isDateFieldVisible && !!form.getFieldValue('stationsId') && !isWorkdayLoading
  const shouldShowHiddenFieldLoading =
    (isStationAreaLoading && !isAreaFieldVisible) ||
    (isStationLoading && !isStationFieldVisible && !canInteractWithAreaField) ||
    (isWorkdayLoading && !isDateFieldVisible && !canInteractWithAreaField && !canInteractWithStationField) ||
    (loadingHoursPicker && !isTimeFieldVisible && !canInteractWithAreaField && !canInteractWithStationField && !canInteractWithDateField)

  const isSubmitDisabled = isInitLoading || isLoading || isStationAreaLoading || isStationLoading || isWorkdayLoading || loadingHoursPicker
  const isBookingSubmitDisabled = isSubmitDisabled || (shouldShowConfirmBookingTerm && !isRedirectConsentChecked)

  return (
    <div className="position-relative">
      {dataTheme?.partnerBackground && <img className="bg-partner" src={dataTheme?.partnerBackground} alt="" />}
      <Form
        className={dataTheme?.partnerBackground ? 'styled-form' : ''}
        name="booking"
        layout="vertical"
        form={form}
        onFinish={onFinish}
        initialValues={{
          scheduleType: dataBookingParam?.scheduleType || optionServiceType[0]?.value,
          licensePlateColor: dataBookingParam?.licensePlateColor || licensePlateColorList[0]?.value,
          vehicleSubCategory: dataBookingParam?.vehicleSubCategory || vehicleSubCategoryOptions[0]?.value,
          vehicleSubType: dataBookingParam?.vehicleSubType || VEHICLE_SUB_TYPE[0]?.value
        }}>
        {() => (
          <>
            <Form.Item
              name="name"
              label="Họ và tên chủ xe"
              rules={[
                {
                  // required: dataBookingParam?.visible_firstName !== false && dataBookingParam?.require_firstName === true,
                  required: dataBookingParam?.visible_firstName !== false && dataBookingParam?.require_firstName !== false,
                  message: 'Vui lòng nhập tên'
                },
                {
                  message: 'Vui lòng nhập tên',
                  pattern: new RegExp(/^\S/)
                }
              ]}
              hidden={dataBookingParam?.visible_firstName === false}>
              <Input className="booking-input booking-input" placeholder="Nguyễn Văn An" type="text" size="large" />
            </Form.Item>
            <Form.Item
              name="phone"
              label="Số điện thoại"
              hidden={dataBookingParam?.visible_phoneNumber === false}
              rules={[
                {
                  // required: dataBookingParam?.visible_phoneNumber !== false && (!isZaloApp || dataBookingParam?.require_phoneNumber === true),
                  required: dataBookingParam?.visible_phoneNumber !== false && dataBookingParam?.require_phoneNumber !== false,
                  message: 'Vui lòng nhập số điện thoại'
                },
                {
                  message: 'Số điện thoại không hợp lệ',
                  pattern: new RegExp(/^(03|05|07|08|09|01)[0-9]{8}$/)
                },
                {
                  max: 11,
                  message: 'Số điện thoại quá dài'
                }
              ]}>
              <Input className="booking-input booking-input" placeholder="Nhập số điện thoại" type="text" size="large" disabled={(isZaloApp && zaloUserPhone?.trim()) || gtelpayUser?.phoneNumber?.trim()} />
            </Form.Item>

            <Form.Item
              name="scheduleType"
              label="Mục đích đặt hẹn"
              required
              rules={[
                {
                  required: dataBookingParam?.visible_scheduleType !== false && dataBookingParam?.require_scheduleType !== false,
                  message: 'Vui lòng chọn mục đích đặt lịch'
                }
              ]}
              hidden={String(dataBookingParam?.visible_scheduleType) === 'false'}
            >
              <CustomSelect isNewUI={isNewUI}
                defaultValue={dataBookingParam?.scheduleType || optionServiceType[0]?.value}
                className="cs-select ant-custom booking-input"
                isSearchable={true}
                placeholder="Vui lòng chọn mục đích đặt lịch"
                styles={customStyles}
                options={paramsScheduleTypeParams ? (scheduleTypes || optionServiceType)?.filter((item) => +item?.value === +paramsScheduleTypeParams) : (scheduleTypes || optionServiceType)}
                menuPlacement="top"
                onChange={(values, scheduleType) => {
                  pendingServiceDraftRef.current = null
                  setScheduleCategory(scheduleType?.scheduleCategory)
                  form.setFieldValue('scheduleType', values)
                  // Nếu config trạm là null, khi đổi mục đích sẽ tự đồng bộ lại trạm:
                  // luồng tư vấn giữ null, luồng đăng kiểm tự chọn trạm mặc định từ danh sách đã có.
                  const isConfigStationNull = !`${dataBookingParam?.stationsCode || ''}`.trim()
                  if (isConfigStationNull && listStation?.length > 0) {
                    const defaultStation = pickDefaultStation(listStation)
                    const isStationFieldVisibleByConfig = getVisibleByMiniAppThenMetadata(dataBookingParam?.visible_StationsCode, scheduleType?.requireScheduleStation)
                    const nextStation = scheduleType?.scheduleCategory === SCHEDULE_BOOKING_TYPE.CONSULTANT && !isStationFieldVisibleByConfig ? null : defaultStation
                    const nextStationId = nextStation?.stationsId ?? null
                    form.setFieldValue('stationsId', nextStationId)
                    setStationSelected(nextStation)
                    onChangeStation(nextStationId, null, nextStation)
                  }
                }}
              />
            </Form.Item>
            {showServiceType && isServiceVisible && (
              <Form.Item
                name="serviceId"
                label="Chọn dịch vụ"
                required={isServiceFieldRequired}
                rules={[
                  {
                    required: isServiceFieldRequired,
                    message: 'Vui lòng chọn dịch vụ'
                  }
                ]}>
                <CustomSelect isNewUI={isNewUI}
                  className="cs-select ant-custom booking-input"
                  isSearchable={true}
                  allowClear
                  placeholder={isServiceRequired ? 'Vui lòng chọn dịch vụ' : 'Dịch vụ tùy chọn'}
                  styles={customStyles}
                  options={stationServiceOptions}
                  menuPlacement="top"
                  notFoundContent="Không có dịch vụ phù hợp"
                  onChange={(values, scheduleType) => {
                    pendingServiceDraftRef.current = null
                    form.setFieldValue('serviceId', values)
                  }}
                />
              </Form.Item>
            )}
            {dataBookingParam?.visible_vehicleIdentity !== false && (
              <Form.Item
                name="licensePlates"
                label="Biển số xe"
                required={dataBookingParam?.visible_vehicleIdentity !== false && isConfigEnabled(dataBookingParam?.require_vehicleIdentity)}
                rules={[
                  {
                    // required: dataBookingParam?.require_vehicleIdentity === true,
                    required: dataBookingParam?.visible_vehicleIdentity !== false && isConfigEnabled(dataBookingParam?.require_vehicleIdentity),
                    validator(_, value) {
                      return validatorPlateNumber(value?.toUpperCase())
                    }
                  }
                ]}
                hidden={dataBookingParam?.visible_vehicleIdentity === false}>
                <Input
                  className="booking-input booking-input"
                  placeholder="59B16856"
                  type="text"
                  size="large"
                  onInput={(e) => {
                    e.target.value = normalizePlate(e.target.value)
                  }}
                />
              </Form.Item>
            )}

            <Form.Item
              name="licensePlateColor"
              label="Màu biển số"
              // hidden={dataBookingParam?.visible_scheduleType === false}
              hidden={dataBookingParam?.visible_vehiclePlateColor === false}
              rules={[
                {
                  // required: dataBookingParam?.visible_scheduleType !== false && dataBookingParam?.require_vehiclePlateColor === true,
                  required: dataBookingParam?.visible_vehiclePlateColor !== false && dataBookingParam?.require_vehiclePlateColor !== false,
                  message: 'Vui lòng chọn màu biển số'
                }
              ]}>
              <CustomSelect isNewUI={isNewUI}
                defaultValue={dataBookingParam?.licensePlateColor || licensePlateColorList[0]?.value}
                className="cs-select ant-custom booking-input"
                isSearchable={false}
                placeholder="Vui lòng chọn màu biển số"
                styles={customStyles}
                options={licensePlateColorList}
                menuPlacement="top"
                onChange={(values) => {
                  form.setFieldValue('licensePlateColor', values)
                }}
              />
            </Form.Item>
            <Row className="justify-content-between">
              {dataBookingParam?.visible_vehicleSubType !== false && (
                <Col span={dataBookingParam?.visible_vehicleSubCategory !== false ? 11 : 24}>
                  <Form.Item
                    className="radio-label"
                    label="Loại phương tiện"
                    name="vehicleSubType"
                    // hidden={dataBookingParam?.visible_vehicleSubCategory === false}
                    hidden={dataBookingParam?.visible_vehicleSubType === false}
                    rules={[
                      {
                        // required: dataBookingParam?.visible_vehicleSubCategory !== false && dataBookingParam?.require_vehicleSubType === true,
                        required: dataBookingParam?.visible_vehicleSubType !== false && dataBookingParam?.require_vehicleSubType !== false,
                        message: 'Vui lòng nhập'
                      }
                    ]}>
                    <CustomSelect isNewUI={isNewUI}
                      className="cs-select ant-custom booking-input"
                      options={VEHICLE_SUB_TYPE}
                      defaultValue={dataBookingParam?.vehicleSubType || VEHICLE_SUB_TYPE[0]?.value}
                      onChange={(values, vehicleType) => {
                        const newFilter = {
                          ...workdayFilter,
                          vehicleType: vehicleType?.vehicleType
                        }
                        setWorkdayFilter(newFilter)
                        handleCategory(values)
                        if (newFilter.stationsId) {
                          onChangeStation(newFilter.stationsId, vehicleType?.vehicleType, stationSelected)
                        }
                      }}
                    />
                  </Form.Item>
                </Col>
              )}
              {dataBookingParam?.visible_vehicleSubCategory !== false && (
                <Col span={dataBookingParam?.visible_vehicleSubType !== false ? 11 : 24}>
                  <Form.Item
                    className="radio-label"
                    label="Phân loại"
                    name="vehicleSubCategory"
                    hidden={dataBookingParam?.visible_vehicleSubCategory === false}
                    rules={[
                      {
                        // required:
                        //   dataBookingParam?.visible_vehicleSubCategory !== false &&
                        //   (dataBookingParam?.require_vehicleSubCategory === 'true' ? true : false),
                        required: dataBookingParam?.visible_vehicleSubCategory !== false && dataBookingParam?.require_vehicleSubCategory !== false,
                        message: 'Vui lòng chọn phân loại'
                      }
                    ]}>
                    <CustomSelect isNewUI={isNewUI}
                      className="cs-select ant-custom booking-input"
                      options={vehicleSubCategoryOptions}
                      defaultValue={dataBookingParam?.vehicleSubCategory || vehicleSubCategoryOptions[0]?.value}
                      onChange={(values) => {
                        form.setFieldValue('vehicleSubCategory', values)
                      }}
                    />
                  </Form.Item>
                </Col>
              )}
            </Row>
            <Form.Item
              name="certificateSeries"
              className="custom-help-text-item"
              extra={<div className="custom-extra-message help" style={{display: "flex", gap: "4px", alignItems: "flex-start"}}><IconHelpTextFill className="form-message-icon" style={{width: 16, height: 16, flexShrink: 0}} /> 
                <span>Nhập số seri GCN để được tự động kiểm tra phạt nguội</span></div>}
              hidden={dataBookingParam?.visible_certificateSeries === false}
              label={
                <div className="custom-label-wrapper">
                  Số seri GCN mới nhất{" "}
                  <span
                    className="help-text-top-right text-primary"
                    onClick={() => {
                      // NOTE: Không xóa (ảnh hưởng theme BIDV)
                      setErrorStatus('info')
                      setIsModalErrOpen(true)
                      setErrorMessage(
                        'Số seri là dãy số có dạng XXXXXXXX.<br>Số seri có thể được tìm thấy trên tem đăng kiểm hoặc dòng chữ cuối cùng ở trang 1 của sổ / giấy đăng kiểm'
                      )
                    }}>
                    <IconHelpText className="form-message-icon" style={{width: 16, height: 16, flexShrink: 0}} />
                    <span>(Tìm số seri)</span>
                  </span>
                </div>
              }
              rules={[
                {
                  // required:
                  //   dataBookingParam?.visible_certificateSeries !== false && (dataBookingParam?.require_certificateSeries === 'true' ? true : false),
                  required: dataBookingParam?.visible_certificateSeries !== false && dataBookingParam?.require_certificateSeries !== false,
                  message: 'Vui lòng nhập số seri GCN'
                },
                {
                  message: 'Số seri GCN không hợp lệ',
                  pattern: new RegExp(/^([a-zA-Z]{2})+(-(?!-))+([0-9]{7}\b)$/)
                }
              ]}>
              <Input
                className="booking-input"
                defaultValue={dataBookingParam?.certificateSeries}
                placeholder="Ví dụ: KA-7461980"
                type="text"
                style={{ textTransform: 'uppercase' }}
                size="large"
                onInput={(event) => {
                  event.target.value = event.target.value.toUpperCase().replace(/\s/g, '')
                }}
              />
            </Form.Item>
            {isShowStationDateTime.showAreaField && (
              <Form.Item
                /* required={dataBookingParam?.visible_StationArea !== false} */
                label="Khu vực"
                name="vntId"
                hidden={dataBookingParam?.visible_StationArea === false}
                rules={[
                  {
                    required: dataBookingParam?.visible_StationArea !== false && dataBookingParam?.require_StationArea !== false,
                    message: 'Vui lòng chọn khu vực'
                  }
                ]}>
                <CustomSelect isNewUI={isNewUI}
                  className="cs-select ant-custom booking-input"
                  showSearch
                  loading={isStationAreaLoading}
                  disabled={isStationAreaLoading}
                  onChange={() => {
                    setStationSelected(null)
                    setStationBookingConfig([])
                    setListStation([])
                    setStationServiceOptions([])
                    setWorkdaySelectedDate(undefined)
                    setListBookingDate([])
                    setListBookingTime([])
                    setWorkdayFilter((prev) => ({ ...prev, stationsId: undefined }))
                    form.setFieldsValue({
                      stationsId: undefined,
                      dateSchedule: undefined,
                      time: undefined,
                      serviceId: undefined
                    })
                  }}
                  placeholder="Vui lòng chọn khu vực"
                  styles={customStyles}
                  options={listStationArea}
                />
              </Form.Item>
            )}
            {isShowStationDateTime.showStationField && (
              <Form.Item
                label="Loại trung tâm"
                name="stationType"
                rules={[
                  {
                    required: dataBookingParam?.visible_StationType === true && dataBookingParam?.require_StationType !== false,
                    message: 'Vui lòng chọn loại trung tâm'
                  }
                ]}
                hidden={dataBookingParam?.visible_StationType !== true}>
                <CustomSelect isNewUI={isNewUI}
                  className="cs-select ant-custom booking-input"
                  placeholder="Vui lòng chọn loại trung tâm"
                  options={stationTypeOptions}
                  onChange={() => {
                    setStationSelected(null)
                    setStationBookingConfig([])
                    setListStation([])
                    setStationServiceOptions([])
                    setWorkdaySelectedDate(undefined)
                    setListBookingDate([])
                    setListBookingTime([])
                    setWorkdayFilter((prev) => ({ ...prev, stationsId: undefined }))
                    form.setFieldsValue({
                      stationsId: undefined,
                      dateSchedule: undefined,
                      time: undefined,
                      serviceId: undefined
                    })
                  }}
                />
              </Form.Item>
            )}

            {isShowStationDateTime.showStationField && (
              <Form.Item
                label="Chọn trạm"
                name="stationsId"
                rules={[
                  {
                    required: dataBookingParam?.visible_StationsCode !== false && dataBookingParam?.require_StationsCode !== false,
                    message: 'Vui lòng chọn trạm'
                  }
                ]}
                hidden={dataBookingParam?.visible_StationsCode === false}>
                <CustomSelect isNewUI={isNewUI}
                  className="cs-select ant-custom booking-input"
                  showSearch
                  filterOption={false}
                  size="middle"
                  loading={isStationLoading}
                  disabled={!form.getFieldValue('vntId')}
                  placeholder="Vui lòng chọn trạm đăng kiểm"
                  style={{
                    customStyles,
                    ...{
                      lineHeight: 48
                    }
                  }}
                  options={stationOptions}
                  menuPlacement="top"
                  onSearch={handleSearchStation}
                  onChange={(value, station) => {
                    pendingServiceDraftRef.current = null
                    form.setFieldValue('stationsId', value)
                    setStationSelected(station)
                    onChangeStation(value, null, station)
                    const stationArea = form.getFieldValue('vntId')
                    if (stationArea) {
                      getStations(
                        {
                          filter: {
                            stationArea,
                            stationType: Number(form.getFieldValue('stationType') ?? dataBookingParam?.stationType ?? defaultStationType)
                          }
                        },
                        (stationList) => {
                          setListStation(stationList)
                        }
                      )
                    }
                  }}
                />
              </Form.Item>
            )}
            {isShowStationDateTime.showDateField && (
              <Form.Item
                name="dateSchedule"
                className="custom-help-text-item"
                label="Ngày hẹn"
                extra={<div className="custom-extra-message help" style={{display: "flex", gap: "4px", alignItems: "flex-start"}}><IconHelpTextFill className="form-message-icon" style={{width: 16, height: 16, flexShrink: 0}} /> <span>Đặt lịch hẹn qua App để được nhắc hẹn tự động</span></div>}
                hidden={dataBookingParam?.visible_dateSchedule === false}
                rules={[
                  {
                    // required: true,
                    required: dataBookingParam?.visible_dateSchedule !== false && dataBookingParam?.require_dateSchedule !== false,
                    message: 'Vui lòng nhập'
                  }
                ]}>
                <BookingDatePicker
                  selectedDate={workdaySelectedDate}
                  setSelectedDate={(date) => {
                    const stId = form.getFieldValue('stationsId')
                    const vType = workdayFilter.vehicleType || VEHICLE_SUB_TYPE[0].vehicleType
                    onChangeDate(date, stId, vType)
                  }}
                  disabled={!form.getFieldValue('stationsId') || isWorkdayLoading}
                  listBookingDate={listBookingDate}
                  currentMonth={workdayFilter.startDate}
                  loading={isWorkdayLoading}
                  setCurrentMonth={(selectedMonth) => {
                    const nf = {
                      ...workdayFilter,
                      startDate: moment(selectedMonth).format(DATE_DISPLAY_FORMAT),
                      endDate: moment(selectedMonth).endOf('months').format(DATE_DISPLAY_FORMAT)
                    }
                    setWorkdayFilter(nf)
                    getBookingDate(nf)
                  }}
                  minAvailableMonth={minMonthAvailable}
                />
              </Form.Item>
            )}
            {isShowStationDateTime.showTimeField && (
              <Form.Item
                label="Giờ hẹn"
                name="time"
                hidden={dataBookingParam?.visible_timeSchedule === false}
                rules={[
                  {
                    // required: true,
                    required: dataBookingParam?.visible_timeSchedule !== false && dataBookingParam?.require_timeSchedule !== false,
                    message: 'Vui lòng chọn giờ hẹn'
                  }
                ]}>
                <BookingHoursPicker
                  disabled={!workdaySelectedDate || loadingHoursPicker}
                  listBookingTime={listBookingTime}
                  loading={loadingHoursPicker}
                  setSelectedTime={(values) => {
                    form.setFieldValue('time', values)
                  }}
                  selectedTime={form.getFieldValue('time')}
                />
              </Form.Item>
            )}
            {shouldShowConfirmBookingTerm && (
              <div className="booking-confirm-consent">
                <Checkbox
                  checked={isRedirectConsentChecked}
                  onChange={(event) => {
                    setIsRedirectConsentChecked(event.target.checked)
                  }}>
                  <span>
                    Tôi đã đọc và đồng ý với{' '}
                  </span>
                  <span onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    setIsConfirmTermModalOpen(true)
                  }} className="booking-confirm-term-link">
                    Điều khoản chia sẻ dữ liệu.
                  </span>
                </Checkbox>
              </div>
            )}
            <div className={`w-100 d-flex justify-content-center ${shouldShowConfirmBookingTerm ? '' : 'mgt-40'}`}>
              {
                <Button className="login__button df" type="primary" htmlType="submit" size="large" disabled={isBookingSubmitDisabled} style={{ opacity: isBookingSubmitDisabled ? 0.5 : 1 }}>
                  Đặt lịch
                </Button>
              }
            </div>
          </>
        )}
      </Form>

      {/* Hiên thị modal đặt lịch thành công và quay về trang trước */}
      <BookingSuccess
        isModalOpen={isModalOpen}
        scheduleType={scheduleTypePopUp}
        setTabKey={setTabKey}
        setIsModalOpen={setIsModalOpen}
        onClose={() => {
          setIsModalOpen(false)
          // history.goBack()
        }}
        redirectUrl={shouldUseConfirmBookingSchedule ? confirmBookingScheduleUrl : undefined}></BookingSuccess>
      <Modal
        centered
        visible={isConfirmTermModalOpen}
        onCancel={() => setIsConfirmTermModalOpen(false)}
        footer={
          <Button className="login__button df" type="primary" onClick={() => setIsConfirmTermModalOpen(false)}>
            Đã hiểu
          </Button>
        }
        className="booking-confirm-term-modal">
        <div className='booking-confirm-term-title'>Điều khoản chia sẻ dữ liệu</div>
        <div className="booking-confirm-term-content" dangerouslySetInnerHTML={{ __html: confirmBookingScheduleTerm }}></div>
      </Modal>
      {isModalErrOpen && (
        <PopupMessage
          isModalOpen={isModalErrOpen}
          onClose={() => {
            setIsModalErrOpen(false)
            // NOTE: Reset status tránh ảnh hưởng thông báo sau
            setErrorStatus('error')
          }}
          text={errorMessage}
          status={errorStatus}
        ></PopupMessage>
      )}
      {/* Hiển thị loading */}
      {(isInitLoading || isLoading || shouldShowHiddenFieldLoading) && (
        <div className="loading" style={(isInitLoading) ? { background: 'white' } : undefined}>
          <div className="text-center">
            <MainLogo height={60} width={60}></MainLogo>
            <Spin style={{ width: '100%' }} className="mt-3" />
          </div>
        </div>
      )}
    </div>
  )
}

export default BookingPartnerForm


