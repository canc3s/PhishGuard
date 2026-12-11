import React from 'react'
import ReactDOM from 'react-dom/client'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'antd/dist/reset.css'
import './styles/global.css'
import App from './App'

// 全局配置 dayjs 中文语言包
dayjs.locale('zh-cn')

ReactDOM.createRoot(document.getElementById('root')).render(<App />)
