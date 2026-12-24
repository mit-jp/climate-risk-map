import { Component, ReactElement } from 'react'
import { Link, Route, BrowserRouter as Router, Routes } from 'react-router-dom'
import Home from './Home'
import DataSourceEditor from './editor/DataSourceEditor'
import DatasetEditor from './editor/DatasetEditor'
import Editor from './editor/Editor'
import ReportCard from './report-card/ReportCard'
import Uploader from './uploader/Uploader'

type ErrorBoundaryProps = { children: ReactElement }

export class ErrorBoundary extends Component<ErrorBoundaryProps, { hasError: boolean }> {
    constructor(props: ErrorBoundaryProps) {
        super(props)
        this.state = { hasError: false }
    }

    static getDerivedStateFromError() {
        return { hasError: true }
    }

    render() {
        // eslint-disable-next-line react/prop-types
        const { children } = this.props
        const { hasError } = this.state
        if (hasError) {
            return (
                <div style={{ padding: '1em' }}>
                    <h2>Something went wrong</h2>
                    <p>
                        <a href="/">Reload the maps</a>
                    </p>
                </div>
            )
        }
        return children
    }
}

function App() {
    return (
        <Router>
            <ErrorBoundary>
                <Routes>
                    <Route path="/uploader" element={<Uploader />} />
                    <Route path="/editor" element={<Editor />} />
                    <Route path="/report-card/:category" element={<ReportCard />} />
                    <Route path="/report-card/:category/:countyId" element={<ReportCard />} />
                    <Route path="/editor/:tabId" element={<Editor />} />
                    <Route path="/dataset-editor" element={<DatasetEditor />} />
                    <Route path="/data-source-editor" element={<DataSourceEditor />} />
                    <Route path="/" element={<Home />} />
                    <Route path="/:tabId" element={<Home />} />
                    <Route path="/:tabId/:region" element={<Home />} />
                    <Route
                        path="*"
                        element={
                            <div style={{ padding: '1em' }}>
                                <h2>There&apos;s nothing here</h2>
                                <p>
                                    <Link to="/">View the maps</Link>
                                </p>
                            </div>
                        }
                    />
                </Routes>
            </ErrorBoundary>
        </Router>
    )
}

export default App
