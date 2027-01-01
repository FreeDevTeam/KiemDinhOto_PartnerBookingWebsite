import { Modal, Button } from 'antd'
import { ReactComponent as SuccessIcon } from './../../assets/icons/success.svg'
import './index.scss'
import { isNewUITheme } from '../../constants/theme'
import { SCHEDULE_TYPE } from '../../constants/serviceOption'
import { useAppParamsContext } from '../../context/AppParamsContext'
import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import BasicAlertPopup from '../../components/BasicComponent/BasicAlertPopup'

const BookingSuccess = ({ isModalOpen, onClose,setTabKey,setIsModalOpen,scheduleType, redirectUrl }) => {
  const consultantTypes = [
    SCHEDULE_TYPE.CONSULTANT_MAINTENANCE,
    SCHEDULE_TYPE.CONSULTANT_INSURANCE,
    SCHEDULE_TYPE.CONSULTANT_RENOVATION,
    SCHEDULE_TYPE.VEHICLE_INSPECTION_CONSULTATION,
    SCHEDULE_TYPE.TRAFFIC_FINE_CONSULTATION,
    SCHEDULE_TYPE.CONSULTANT_TNDS_INSURANCE,
  ]
  const isConsultantType = consultantTypes.includes(scheduleType)
  const { isWebView, checkUrlParamSaveContext } = useAppParamsContext()
  const location = useLocation()
  useEffect(() => {
    checkUrlParamSaveContext('isWebView')
  }, [checkUrlParamSaveContext, location.search])
  
  const handleViewListBooking=()=>{
    setTimeout(() => {
      setTabKey()
    }, 1000);
    return(
      setIsModalOpen(false),
      setTabKey('bookingList')
      )
  }

  const handleConfirm = () => {
    if (redirectUrl) {
      window.location.href = redirectUrl
      return
    }
    onClose()
  }

  // NOTE: Theme BIDV, VNPT (NEW_UI_THEME_LIST) sử dụng giao diện popup kiểu mới (BasicAlertPopup)
  // Các theme khác tạm thời vẫn dùng Modal cũ để tránh ảnh hưởng giao diện hiện tại
  const isNewUI = isNewUITheme(document.body.getAttribute('data-theme'))

  if (isNewUI) {
    const extraContent = isConsultantType && !(isWebView) ? (
      <>
        <p style={{ margin: '15px 0' }}>
          Bạn có thể tham khảo thông tin tại các nhóm, cộng đồng để có câu trả lời nhanh hơn
        </p>
        <Button 
          type="primary" 
          block
          onClick={() => window.open('https://www.facebook.com/groups/940007330455923', '_blank')}
          style={{ color: 'white' }}
          className="login__button df"
        >
          Tham gia cộng đồng đăng kiểm
        </Button>
      </>
    ) : null;

    return (
      <BasicAlertPopup
        visible={isModalOpen}
        onClose={onClose}
        type="success"
        title="Đặt lịch thành công"
        content="Thông tin đã được chuyển đến tư vấn viên của chúng tôi. Nhân viên tư vấn sẽ sớm liên hệ lại để hỗ trợ tư vấn cho bạn."
        buttonText={redirectUrl ? 'Đồng ý' : 'Xác nhận'}
        onConfirm={handleConfirm}
        extraContent={extraContent}
      />
    )
  }

  return (
    <>
      <Modal title="" visible={isModalOpen} footer={null} closable={false} maskClosable={false} keyboard={false} className="text-center" centered >
        <div className={'register app-container'} style={{ maxWidth: 600, margin: 'auto', padding:15}}>
          <div className="register-success text-center">
            <SuccessIcon className={'text-center'} />
            <div className='mb-4'>
              <div className="mb-2">
                <div className='title-normal text-uppercase m-2'>Đặt lịch thành công</div>
              </div>
              <div>Thông tin đã được chuyển đến tư vấn viên của chúng tôi. Nhân viên tư vấn sẽ sớm liên hệ lại để hỗ trợ tư vấn cho bạn.</div>
            </div>
            <div>
            {isConsultantType && !(isWebView) && (
              <>
            <p style={{ margin: '15px 0' }}>
                Bạn có thể tham khảo thông tin tại các nhóm, cộng đồng để có câu trả lời nhanh hơn
                </p>
                <Button 
                    type="primary" 
                    block
                    onClick={() => window.open('https://www.facebook.com/groups/940007330455923', '_blank')}
                    style={{ color:'white' }}
                    className='login__button df'
                >
                  Tham gia cộng đồng đăng kiểm
              </Button>
              </>
            )}
              <Button className="login__button df" onClick={handleConfirm} type="primary" htmlType="submit" size="large">
                {redirectUrl ? 'Đồng ý' : 'Xác nhận'}
              </Button>
            </div>
          </div>
        </div>
      </Modal>
    </>
  )
}

export default BookingSuccess
